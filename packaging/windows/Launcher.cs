using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal static class Launcher {
    const string Title = "PixlBox Community";
#if STORE
    const string Port = "4379";
    const string Prefix = @"Local\PixlBox.Community.Store.";
    const Environment.SpecialFolder Root = Environment.SpecialFolder.UserProfile;
#else
    const string Port = "4378";
    const string Prefix = @"Local\PixlBox.Community.";
    const Environment.SpecialFolder Root = Environment.SpecialFolder.LocalApplicationData;
#endif
    const string Url = "http://127.0.0.1:" + Port + "/";
    // Every account on this PC can reach 127.0.0.1, so the archive only answers
    // a browser opened with this key. It changes at each start and is never saved.
    static string link;
    static string NewKey() {
        var bytes = new byte[32];
        using (var random = RandomNumberGenerator.Create()) random.GetBytes(bytes);
        return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
    }
    static void Open() {
        try { Process.Start(new ProcessStartInfo(link) { UseShellExecute = true }); }
        catch { MessageBox.Show("Windows could not open your web browser. Right-click the PixlBox tray icon, choose Copy private link and paste it into a browser on this PC.", Title); }
    }
    static void CopyLink() {
        try { Clipboard.SetText(link); }
        catch { MessageBox.Show("Windows could not copy the link. Please try again.", Title); }
    }
    [STAThread]
    static int Main(string[] args) {
        bool quiet = Array.IndexOf(args, "--no-browser") >= 0;
        bool quit = Array.IndexOf(args, "--quit") >= 0;
        try {
            bool first;
            using (var mutex = new Mutex(true, Prefix+"Instance", out first))
            using (var exit = new EventWaitHandle(false, EventResetMode.AutoReset, Prefix+"Exit"))
            using (var reopen = new EventWaitHandle(false, EventResetMode.AutoReset, Prefix+"Open")) {
                if (quit) {
                    if (first) return 0;
                    exit.Set();
                    try { return mutex.WaitOne(12000) ? 0 : 1; }
                    catch (AbandonedMutexException) { return 0; }
                }
                if (!first) { if (!quiet) reopen.Set(); return 0; }
                try { return Run(quiet, exit, reopen); }
                finally { mutex.ReleaseMutex(); }
            }
        } catch (Exception ex) {
            if (!quiet && !quit) MessageBox.Show(ex.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
    static int Run(bool quiet, EventWaitHandle exit, EventWaitHandle reopen) {
        string folder = AppDomain.CurrentDomain.BaseDirectory;
        var info = new ProcessStartInfo(Path.Combine(folder, "node.exe"), "desktop.js") {
            UseShellExecute = false, WorkingDirectory = folder, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8
        };
        info.EnvironmentVariables.Remove("NODE_OPTIONS");
        info.EnvironmentVariables.Remove("NODE_PATH");
        string home = Environment.GetFolderPath(Root);
        if (String.IsNullOrEmpty(home)) throw new IOException("Windows user folder unavailable.");
        string data = Path.Combine(home, Title, "Data");
        info.EnvironmentVariables["PIXLBOX_DESKTOP_DATA"] = data;
        info.EnvironmentVariables["PIXLBOX_DESKTOP_PORT"] = Port;
        // The packaging tests start without a browser and choose the key themselves.
        string key = quiet ? Environment.GetEnvironmentVariable("PIXLBOX_TEST_KEY") : null;
        if (String.IsNullOrEmpty(key)) key = NewKey();
        info.EnvironmentVariables["PIXLBOX_DESKTOP_ACCESS"] = key;
        info.EnvironmentVariables.Remove("PIXLBOX_TEST_KEY");
        link = Url + "open?key=" + key;
        using (var child = Process.Start(info))
        using (var tray = new NotifyIcon())
        using (var menu = new ContextMenuStrip())
        using (var timer = new System.Windows.Forms.Timer()) {
            child.BeginErrorReadLine();
            try {
                var ready = child.StandardOutput.ReadLineAsync();
                string line = ready.Wait(15000) ? ready.Result : null;
                if (line != "ready" || child.HasExited)
                    // desktop.js explains problems such as a busy port in one sentence.
                    throw new Exception(line != null && line.StartsWith("PixlBox ", StringComparison.Ordinal) ? line :
                        "PixlBox could not open the local archive. Check that port " + Port + " is free and the data folder is writable.");
                menu.Items.Add("Open archive", null, (s,e) => Open());
                menu.Items.Add("Copy private link", null, (s,e) => CopyLink());
                menu.Items.Add("Open data folder", null, (s,e) => Process.Start("explorer.exe", "\"" + data + "\""));
                menu.Items.Add("Quit PixlBox", null, (s,e) => Application.ExitThread());
                tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                tray.Text = Title;
                tray.ContextMenuStrip = menu;
                tray.DoubleClick += (s,e) => Open();
                tray.Visible = true;
                timer.Interval = 250;
                timer.Tick += (s,e) => {
                    if (exit.WaitOne(0) || child.HasExited) Application.ExitThread();
                    else if (reopen.WaitOne(0)) Open();
                };
                timer.Start();
                if (!quiet) Open();
                Application.Run();
                if (child.HasExited) throw new Exception("The local PixlBox server stopped. Reopen PixlBox to try again.");
                return 0;
            } finally {
                tray.Visible = false;
                if (!child.HasExited) {
                    child.StandardInput.Close();
                    // A leftover server would keep the port and block an update.
                    if (!child.WaitForExit(9000)) {
                        try { child.Kill(); } catch (InvalidOperationException) { } catch (System.ComponentModel.Win32Exception) { }
                    }
                }
            }
        }
    }
}
