// Windows tray owner for one personal Nomi instance per Windows login.
// Child control travels through redirected stdin. No shutdown web endpoint.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

sealed class Nomi : Form {
    const string Key = @"Local\Nomi9B.Personal.";
    readonly EventWaitHandle show, stop;
    readonly Process child = new Process();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Label state = new Label(), detail = new Label();
    readonly Button chat = new Button(), power = new Button();
    readonly System.Windows.Forms.Timer poll = new System.Windows.Forms.Timer();
    readonly bool background;
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    string address, failure;
    bool stopping, finished;

    static int Shortcut(bool desktop) {
        try {
            string root=Path.GetDirectoryName(Application.ExecutablePath);
            string dir=desktop ? Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) : Environment.CurrentDirectory;
            if(String.IsNullOrEmpty(dir)) throw new IOException("Unable to find the Windows desktop.");
            string path=Path.Combine(dir,"Nomi.lnk");
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            dynamic link=shell.CreateShortcut(path);
            if(File.Exists(path) && !String.Equals((string)link.TargetPath,Application.ExecutablePath,StringComparison.OrdinalIgnoreCase))
                throw new IOException("An unrelated Nomi shortcut already exists. It was left untouched.");
            link.TargetPath=Application.ExecutablePath;
            link.Arguments="";
            link.WorkingDirectory=root;
            link.IconLocation=Application.ExecutablePath+",0";
            link.Description="Start Nomi, reopen chat or turn off the local assistant";
            link.Save();
            dynamic check=shell.CreateShortcut(path);
            if(!File.Exists(path) || !String.Equals((string)check.TargetPath,Application.ExecutablePath,StringComparison.OrdinalIgnoreCase) ||
                !String.IsNullOrEmpty((string)check.Arguments) || !String.Equals((string)check.WorkingDirectory,root,StringComparison.OrdinalIgnoreCase))
                throw new IOException("Shortcut verification failed.");
            if(desktop) MessageBox.Show("Nomi is on your desktop. Open it to start, then open it again for controls.","Nomi");
            return 0;
        } catch(Exception error) {
            if(desktop) MessageBox.Show(error.Message,"Nomi shortcut",MessageBoxButtons.OK,MessageBoxIcon.Warning);
            return 1;
        }
    }

    [STAThread]
    static int Main(string[] args) {
        if(Array.IndexOf(args,"--install")>=0) return Shortcut(true);
        if(Array.IndexOf(args,"--shortcut-here")>=0) return Shortcut(false);
        bool off = Array.IndexOf(args,"--stop") >= 0;
        bool quiet = Array.IndexOf(args,"--background") >= 0;
        bool probe = Array.IndexOf(args,"--status") >= 0;
        bool owner;
        using(var show = new EventWaitHandle(false,EventResetMode.AutoReset,Key+"Show",out owner))
        using(var stop = new EventWaitHandle(false,EventResetMode.AutoReset,Key+"Stop")) {
            if (probe) return owner ? 1 : 0;
            if (off) { if (!owner) stop.Set(); return 0; }
            if (!owner) { if(!quiet) show.Set(); return 0; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try {
                using(var ui = new Nomi(show,stop,quiet)) {
                    if (!quiet) ui.Reveal();
                    Application.Run();
                }
                return 0;
            } catch(Exception e) {
                if (!quiet) MessageBox.Show(e.Message,"Nomi",MessageBoxButtons.OK,MessageBoxIcon.Warning);
                return 1;
            }
        }
    }
    public Nomi(EventWaitHandle showEvent, EventWaitHandle stopEvent, bool quiet) {
        show=showEvent; stop=stopEvent; background=quiet;
        Text="Nomi"; Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(22,22,26); ForeColor=Color.White;
        Font=new Font("Segoe UI",10); FormBorderStyle=FormBorderStyle.FixedDialog;
        MaximizeBox=false; MinimizeBox=false; StartPosition=FormStartPosition.CenterScreen;
        AutoScaleDimensions=new SizeF(96,96); AutoScaleMode=AutoScaleMode.Dpi;
        ClientSize=new Size(380,165);
        var image=new PictureBox {Image=Icon.ToBitmap(),SizeMode=PictureBoxSizeMode.CenterImage};
        image.SetBounds(18,21,46,46); Controls.Add(image);
        state.SetBounds(74,20,296,30); state.Font=new Font("Segoe UI",13,FontStyle.Bold);
        detail.SetBounds(75,52,298,45); detail.ForeColor=Color.Silver;
        Controls.Add(state); Controls.Add(detail);
        Setup(chat,"Open chat",22,Color.White,Color.Black);
        Setup(power,"Turn off",196,Color.FromArgb(58,57,64),Color.White);
        chat.Enabled=false;
        chat.Click+=(sender,e)=>OpenChat();
        power.Click+=(sender,e)=>Shutdown();
        FormClosing+=(sender,e)=>{
            if(!finished && e.CloseReason==CloseReason.UserClosing) { e.Cancel=true; Hide(); }
            else if(!finished) Shutdown();
        };
        var menu=new ContextMenuStrip();
        menu.Items.Add("Open Nomi",null,(sender,e)=>OpenChat());
        menu.Items.Add("Show controls",null,(sender,e)=>Reveal());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Turn off Nomi",null,(sender,e)=>Shutdown());
        tray.Icon=Icon; tray.ContextMenuStrip=menu;
        tray.MouseClick+=(sender,e)=>{ if(e.Button==MouseButtons.Left) Reveal(); };
        Status("Starting Nomi","Checking your local 9B model.");
        var handle=Handle;
        var info=new ProcessStartInfo("node.exe","remote\\rehearse.mjs --open --no-browser --tray");
        info.WorkingDirectory=root; info.CreateNoWindow=true; info.UseShellExecute=false;
        info.RedirectStandardInput=info.RedirectStandardOutput=info.RedirectStandardError=true;
        info.EnvironmentVariables["PATH"] += ";" + Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Programs\Ollama");
        string node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"nodejs\node.exe");
        if(File.Exists(node)) info.FileName=node;
        child.StartInfo=info;
        child.OutputDataReceived+=(sender,e)=>{ if(e.Data!=null) Dispatch(()=>Output(e.Data)); };
        child.ErrorDataReceived+=(sender,e)=>{
            if(e.Data!=null && e.Data.StartsWith("Error: ")) failure=e.Data.Substring(7);
        };
        child.Start(); child.BeginOutputReadLine(); child.BeginErrorReadLine();
        tray.Visible=true;
        poll.Interval=250;
        poll.Tick+=(sender,e)=>{
            if(child.HasExited) {
                poll.Stop(); child.WaitForExit(); finished=true;
                tray.Visible=false; tray.Dispose();
                if(!stopping && !background) MessageBox.Show(failure ?? "Nomi stopped unexpectedly. Run Start Nomi.cmd --console to see the details.","Nomi",MessageBoxButtons.OK,MessageBoxIcon.Warning);
                child.Dispose(); Application.ExitThread(); return;
            }
            if(stop.WaitOne(0)) Shutdown();
            if(show.WaitOne(0)) Reveal();
        };
        poll.Start();
    }
    void Setup(Button button,string title,int x,Color bg,Color fg) {
        button.Text=title; button.FlatStyle=FlatStyle.Flat; button.FlatAppearance.BorderSize=0;
        button.SetBounds(x,104,162,40); button.BackColor=bg; button.ForeColor=fg;
        button.Cursor=Cursors.Hand; Controls.Add(button);
    }
    void Dispatch(Action a) { try { BeginInvoke(a); } catch(InvalidOperationException) {} }
    void Status(string label,string caption) {
        state.Text=label; detail.Text=caption; tray.Text="Nomi - "+label;
    }
    void Reveal() { Show(); BringToFront(); Activate(); }
    void OpenChat() {
        if(address==null || stopping) { Reveal(); return; }
        try { Process.Start(new ProcessStartInfo(address){UseShellExecute=true}); Hide(); }
        catch { Status("Open in your browser",address); Reveal(); }
    }
    void Shutdown() {
        if(stopping || finished) return;
        stopping=true; power.Enabled=chat.Enabled=false;
        Status("Turning off","Closing services and releasing the model.");
        try { child.StandardInput.WriteLine("stop"); child.StandardInput.Flush(); }
        catch(IOException) {} catch(InvalidOperationException) {}
    }
    void Output(string line) {
        if(stopping || finished) return;
        if(line.StartsWith("NOMI_UI=")) {
            Uri url;
            if(!Uri.TryCreate(line.Substring(8),UriKind.Absolute,out url) || url.Scheme!="http" || url.Host!="127.0.0.1" || url.UserInfo!="") return;
            address=url.AbsoluteUri; chat.Enabled=true;
            Status("Loading the model","The chat is open. You can type while it loads.");
            if(!background) OpenChat();
        } else if(line.StartsWith("NOMI_READY=")) {
            Status("Nomi is running","Qwen 3.5 9B  /  "+line.Substring(11)+"  /  Local");
        }
    }
}
