using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("J.A.R.V.I.S. Launcher")]
[assembly: AssemblyDescription("Windows Codex launcher")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class Bootstrap
{
    [STAThread]
    private static int Main()
    {
        var folder = AppDomain.CurrentDomain.BaseDirectory;
        var runtime = Path.Combine(folder, "runtime", "electron.exe");
        var entry = Path.Combine(folder, "src", "main.cjs");
        try
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = runtime,
                Arguments = "\"" + entry + "\"",
                WorkingDirectory = folder,
                UseShellExecute = false,
                CreateNoWindow = true
            });
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show("启动失败。请将启动器与 runtime、src 文件夹放在同一目录。\r\n" + ex.Message,
                "J.A.R.V.I.S.", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
