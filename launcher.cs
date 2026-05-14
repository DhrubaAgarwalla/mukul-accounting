using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;

// ================================================================
// CashBook Pro Launcher v3
// - TcpListener HTTP server (zero admin needed)
// - Server stays alive permanently until user closes app
// - Browser opens; if it reuses existing window that's fine
// - NotifyIcon in system tray to close the app
// ================================================================
public class CashBookLauncher : Form {

    static string baseDir;
    static string dataFile;
    static TcpListener server;
    static volatile bool running = true;
    const int PORT = 54321;
    static NotifyIcon trayIcon;

    [STAThread]
    public static void Main() {
        baseDir  = AppDomain.CurrentDomain.BaseDirectory;
        dataFile = Path.Combine(baseDir, "cashbook_data.json");

        if (!File.Exists(Path.Combine(baseDir, "index.html"))) {
            MessageBox.Show("Error: 'index.html' not found in:\n" + baseDir,
                "CashBook Pro", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        // Start server BEFORE launching browser
        try {
            server = new TcpListener(IPAddress.Loopback, PORT);
            server.Server.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
            server.Start();
        } catch (SocketException) {
            // Already running? Just open browser and exit
            OpenBrowserOnly("http://localhost:" + PORT + "/index.html");
            return;
        }

        // Server thread — stays alive until running=false
        Thread serverThread = new Thread(AcceptLoop);
        serverThread.IsBackground = true;
        serverThread.Start();

        // Open browser
        Thread browserThread = new Thread(() => {
            Thread.Sleep(300); // tiny delay so server is ready
            OpenBrowserOnly("http://localhost:" + PORT + "/index.html");
        });
        browserThread.IsBackground = true;
        browserThread.Start();

        // Monitor if the pendrive is removed
        StartDriveMonitor();

        // Run as a hidden Windows Form with system tray icon
        // This keeps the process alive permanently
        Application.EnableVisualStyles();
        Application.Run(new CashBookLauncher());
    }

    public CashBookLauncher() {
        // Hidden window
        this.WindowState = FormWindowState.Minimized;
        this.ShowInTaskbar = false;
        this.Opacity = 0;
        this.Text = "CashBook Pro Server";
        this.FormBorderStyle = FormBorderStyle.FixedToolWindow;
        this.Size = new System.Drawing.Size(1, 1);

        // System tray icon
        trayIcon = new NotifyIcon();
        trayIcon.Text = "CashBook Pro - Running (port " + PORT + ")";
        // Use a simple built-in icon
        trayIcon.Icon = System.Drawing.SystemIcons.Application;
        trayIcon.Visible = true;

        var menu = new ContextMenu();
        menu.MenuItems.Add("Open CashBook Pro", (s, e) => {
            OpenBrowserOnly("http://localhost:" + PORT + "/index.html");
        });
        menu.MenuItems.Add("-");
        menu.MenuItems.Add("Exit Server", (s, e) => {
            Shutdown();
        });
        trayIcon.ContextMenu = menu;
        trayIcon.DoubleClick += (s, e) => {
            OpenBrowserOnly("http://localhost:" + PORT + "/index.html");
        };

        this.Load += (s, e) => this.Hide();
    }

    protected override void OnFormClosing(FormClosingEventArgs e) {
        trayIcon.Visible = false;
        running = false;
        try { server.Stop(); } catch {}
        base.OnFormClosing(e);
    }

    static Process browserProcess;

    // ──────────────────────────────────────────────────────────────
    static void OpenBrowserOnly(string url) {
        string[] paths = {
            @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            @"C:\Program Files\Google\Chrome\Application\chrome.exe",
            @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            Environment.ExpandEnvironmentVariables(@"%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"),
            Environment.ExpandEnvironmentVariables(@"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe")
        };

        string browser = "";
        foreach (string p in paths)
            if (File.Exists(p)) { browser = p; break; }

        try {
            ProcessStartInfo psi;
            if (!string.IsNullOrEmpty(browser)) {
                string profileDir = Path.Combine(baseDir, "browser_profile_v2");
                Directory.CreateDirectory(profileDir);
                psi = new ProcessStartInfo {
                    FileName  = browser,
                    Arguments = "--app=\"" + url + "\" --user-data-dir=\"" + profileDir +
                                "\" --no-first-run --no-default-browser-check --window-size=1400,900",
                    UseShellExecute = false
                };
            } else {
                psi = new ProcessStartInfo(url) { UseShellExecute = true };
            }
            browserProcess = Process.Start(psi);
        } catch (Exception ex) {
            MessageBox.Show("Could not open browser: " + ex.Message +
                "\n\nManually open: " + url, "CashBook Pro");
        }
    }

    // Monitor if the pendrive is removed
    static void StartDriveMonitor() {
        Thread t = new Thread(() => {
            while (running) {
                Thread.Sleep(2000);
                if (!Directory.Exists(baseDir)) {
                    // Drive removed! Shutdown everything.
                    Shutdown();
                    break;
                }
            }
        });
        t.IsBackground = true;
        t.Start();
    }

    static void Shutdown() {
        running = false;
        if (trayIcon != null) {
            trayIcon.Visible = false;
            trayIcon.Dispose();
        }
        try {
            if (browserProcess != null && !browserProcess.HasExited) {
                browserProcess.Kill();
            }
        } catch {}
        try { if (server != null) server.Stop(); } catch {}
        Application.Exit();
        Environment.Exit(0);
    }

    // ──────────────────────────────────────────────────────────────
    static void AcceptLoop() {
        while (running) {
            try {
                TcpClient client = server.AcceptTcpClient();
                ThreadPool.QueueUserWorkItem(_ => HandleClient(client));
            } catch { break; }
        }
    }

    static void HandleClient(object obj) {
        TcpClient client = (TcpClient)obj;
        try {
            using (client) {
                NetworkStream ns = client.GetStream();
                ns.ReadTimeout  = 5000;
                ns.WriteTimeout = 10000;

                string request = ReadHeaders(ns);
                if (string.IsNullOrEmpty(request)) return;

                string[] lines = request.Split('\n');
                string[] parts = lines[0].Trim().Split(' ');
                if (parts.Length < 2) return;

                string method  = parts[0].ToUpper();
                string rawPath = parts[1].Split('?')[0];
                string path    = Uri.UnescapeDataString(rawPath).TrimStart('/');

                // CORS preflight
                if (method == "OPTIONS") {
                    SendResponse(ns, "HTTP/1.1 204 No Content\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n" +
                        "Access-Control-Allow-Headers: Content-Type\r\n" +
                        "Content-Length: 0\r\n\r\n", null);
                    return;
                }

                // GET /api/data
                if (method == "GET" && path == "api/data") {
                    string fileToRead = dataFile;
                    
                    // Allow reading specific backup files if requested
                    int queryIdx = parts[1].IndexOf('?');
                    if (queryIdx >= 0) {
                        string query = parts[1].Substring(queryIdx + 1);
                        foreach (string qp in query.Split('&')) {
                            if (qp.StartsWith("file=")) {
                                string requestedFile = Uri.UnescapeDataString(qp.Substring(5));
                                // Security check: ensure it's within baseDir and is a json file
                                string fullPath = Path.GetFullPath(Path.Combine(baseDir, requestedFile));
                                if (fullPath.StartsWith(baseDir) && fullPath.EndsWith(".json") && File.Exists(fullPath)) {
                                    fileToRead = fullPath;
                                }
                            }
                        }
                    }

                    string json = File.Exists(fileToRead)
                        ? File.ReadAllText(fileToRead, Encoding.UTF8) : "{}";
                    byte[] body = Encoding.UTF8.GetBytes(json);
                    SendResponse(ns,
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Content-Length: " + body.Length + "\r\n\r\n", body);
                    return;
                }

                // POST /api/data
                if (method == "POST" && path == "api/data") {
                    int len = 0;
                    foreach (string l in lines)
                        if (l.ToLower().StartsWith("content-length:"))
                            int.TryParse(l.Split(':')[1].Trim(), out len);

                    byte[] bodyBuf = ReadBody(ns, len);
                    string bodyText = Encoding.UTF8.GetString(bodyBuf);

                    // 1. Save main data file
                    File.WriteAllText(dataFile, bodyText, Encoding.UTF8);

                    // 2. Robust Backup Rotation
                    try {
                        string backupDir = Path.Combine(baseDir, "backups");
                        if (!Directory.Exists(backupDir)) Directory.CreateDirectory(backupDir);

                        // Save with timestamp
                        string timestamp = DateTime.Now.ToString("yyyyMMdd_HHmmss");
                        string bkFile = Path.Combine(backupDir, "cashbook_" + timestamp + ".json");
                        File.WriteAllText(bkFile, bodyText, Encoding.UTF8);

                        // Also update the daily legacy backup for compatibility
                        string dailyBk = Path.Combine(baseDir, "cashbook_backup_" + DateTime.Now.ToString("yyyy-MM-dd") + ".json");
                        File.WriteAllText(dailyBk, bodyText, Encoding.UTF8);

                        // Keep only last 50 backups
                        var files = new DirectoryInfo(backupDir).GetFiles("cashbook_*.json");
                        if (files.Length > 50) {
                            Array.Sort(files, (a, b) => a.CreationTime.CompareTo(b.CreationTime));
                            for (int i = 0; i < files.Length - 50; i++) files[i].Delete();
                        }
                    } catch {}

                    byte[] ok = Encoding.UTF8.GetBytes("{\"ok\":true}");
                    SendResponse(ns,
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Content-Length: " + ok.Length + "\r\n\r\n", ok);
                    return;
                }

                // GET /api/backups - List available backups
                if (method == "GET" && path == "api/backups") {
                    var list = new StringBuilder("[");
                    try {
                        string backupDir = Path.Combine(baseDir, "backups");
                        if (Directory.Exists(backupDir)) {
                            var files = new DirectoryInfo(backupDir).GetFiles("cashbook_*.json");
                            Array.Sort(files, (a, b) => b.CreationTime.CompareTo(a.CreationTime)); // Newest first
                            for (int i = 0; i < files.Length; i++) {
                                list.AppendFormat("{{\"name\":\"{0}\",\"date\":\"{1}\",\"size\":{2}}}", 
                                    files[i].Name, files[i].CreationTime.ToString("yyyy-MM-dd HH:mm:ss"), files[i].Length);
                                if (i < files.Length - 1) list.Append(",");
                            }
                        }
                    } catch {}
                    list.Append("]");
                    byte[] body = Encoding.UTF8.GetBytes(list.ToString());
                    SendResponse(ns,
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Content-Length: " + body.Length + "\r\n\r\n", body);
                    return;
                }

                // POST /api/shutdown
                if (method == "POST" && path == "api/shutdown") {
                    byte[] ok = Encoding.UTF8.GetBytes("{\"ok\":true}");
                    SendResponse(ns,
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Content-Length: " + ok.Length + "\r\n\r\n", ok);
                    
                    // Exit the application after a tiny delay to allow response to send
                    new Thread(() => {
                        Thread.Sleep(500);
                        Environment.Exit(0);
                    }).Start();
                    return;
                }

                // Static files
                if (string.IsNullOrEmpty(path)) path = "index.html";
                string filePath = Path.Combine(baseDir,
                    path.Replace('/', Path.DirectorySeparatorChar));

                if (File.Exists(filePath)) {
                    string ext  = Path.GetExtension(filePath).ToLower();
                    string mime = ext == ".html" ? "text/html; charset=utf-8"
                                : ext == ".js"   ? "application/javascript"
                                : ext == ".css"  ? "text/css"
                                : ext == ".json" ? "application/json"
                                : ext == ".png"  ? "image/png"
                                : ext == ".ico"  ? "image/x-icon"
                                : "application/octet-stream";
                    byte[] fb = File.ReadAllBytes(filePath);
                    SendResponse(ns,
                        "HTTP/1.1 200 OK\r\nContent-Type: " + mime + "\r\n" +
                        "Content-Length: " + fb.Length + "\r\n\r\n", fb);
                } else {
                    byte[] nb = Encoding.UTF8.GetBytes("Not Found");
                    SendResponse(ns,
                        "HTTP/1.1 404 Not Found\r\nContent-Length: " + nb.Length + "\r\n\r\n", nb);
                }
            }
        } catch {}
    }

    static string ReadHeaders(NetworkStream ns) {
        var sb = new StringBuilder();
        byte[] buf = new byte[1];
        try {
            while (true) {
                if (ns.Read(buf, 0, 1) == 0) break;
                sb.Append((char)buf[0]);
                if (sb.Length >= 4 && sb.ToString(sb.Length - 4, 4) == "\r\n\r\n") break;
            }
        } catch {}
        return sb.ToString();
    }

    static byte[] ReadBody(NetworkStream ns, int length) {
        if (length <= 0) return new byte[0];
        byte[] buf = new byte[length];
        int read = 0;
        try {
            while (read < length) {
                int n = ns.Read(buf, read, length - read);
                if (n == 0) break;
                read += n;
            }
        } catch {}
        return buf;
    }

    static void SendResponse(NetworkStream ns, string headers, byte[] body) {
        byte[] hb = Encoding.UTF8.GetBytes(headers);
        ns.Write(hb, 0, hb.Length);
        if (body != null && body.Length > 0) ns.Write(body, 0, body.Length);
        ns.Flush();
    }
}


