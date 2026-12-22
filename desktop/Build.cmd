@echo off
setlocal
cd /d "%~dp0.." || exit /b 1
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /optimize+ /win32icon:desktop\Nomi.ico /out:Nomi.exe /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:Microsoft.CSharp.dll desktop\Nomi.cs
exit /b %errorlevel%
