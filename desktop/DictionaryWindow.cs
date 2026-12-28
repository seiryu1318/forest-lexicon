using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ForestLexicon {
    sealed partial class DictionaryWindow : Form {
        const string Page = "https://seiryu1318.github.io/forest-lexicon/pc.html";
        readonly WebView2 browser = new WebView2();
        readonly Button retry = new Button();
        RegisteredWaitHandle wake;
        internal int Result;

        internal DictionaryWindow() {
            var area = Screen.FromPoint(Cursor.Position).WorkingArea;
            Text = Program.Title;
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            StartPosition = FormStartPosition.Manual;
            MinimumSize = new Size(Math.Min(area.Width, 390), Math.Min(area.Height, 340));
            Width = Math.Min(2000, (int)(area.Width * .89));
            Height = (int)(area.Height * .91);
            Left = area.Left + (area.Width - Width)/2;
            Top = area.Top + (area.Height - Height)/2;
            BackColor = Color.FromArgb(6, 57, 50);
            browser.DefaultBackgroundColor = BackColor;
            browser.Dock = DockStyle.Fill;
            Controls.Add(browser);
            retry.Dock = DockStyle.Fill;
            retry.Text = "사전을 불러오지 못했습니다.\n\n다시 시도";
            retry.BackColor = BackColor;
            retry.ForeColor = Color.White;
            retry.FlatStyle = FlatStyle.Flat;
            retry.FlatAppearance.BorderSize = 0;
            retry.Font = new Font("맑은 고딕", 13);
            retry.Visible = false;
            retry.Click += delegate {
                retry.Visible = false;
                browser.Visible = true;
                browser.CoreWebView2.Navigate(Page);
            };
            Controls.Add(retry);
            retry.BringToFront();
#if TEST
            Opacity = 0;
            ShowInTaskbar = false;
            Left = -30000;
#endif
        }

        protected override async void OnShown(EventArgs e) {
            base.OnShown(e);
            try {
                if (Program.ActivateWindow != null) {
                    wake = ThreadPool.RegisterWaitForSingleObject(Program.ActivateWindow, delegate {
                        try {
                            BeginInvoke((Action)delegate {
                                if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
                                Activate();
                            });
                        } catch (InvalidOperationException) { }
                    }, null, Timeout.Infinite, false);
                }
                CoreWebView2Environment.SetLoaderDllFolderPath(Program.Loader);
                var environment = await CoreWebView2Environment.CreateAsync(null,
                    Path.Combine(Program.Profile, "WebView2"));
                if (IsDisposed || Disposing) return;
                await browser.EnsureCoreWebView2Async(environment);
                if (IsDisposed || Disposing) return;
                var core = browser.CoreWebView2;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsWebMessageEnabled = true;
                core.Settings.IsBuiltInErrorPageEnabled = false;
                core.NavigationStarting += delegate(object _, CoreWebView2NavigationStartingEventArgs args) {
                    if (IsDictionary(args.Uri)) return;
                    args.Cancel = true;
                    if (args.IsUserInitiated) OpenExternal(args.Uri);
                };
                core.NewWindowRequested += delegate(object _, CoreWebView2NewWindowRequestedEventArgs args) {
                    args.Handled = true;
                    if (args.IsUserInitiated) OpenExternal(args.Uri);
                };
                core.NavigationCompleted += delegate(object _, CoreWebView2NavigationCompletedEventArgs args) {
                    if (args.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
                    if (!args.IsSuccess || args.HttpStatusCode >= 400) {
                        retry.Visible = true;
                        browser.Visible = false;
                    }
                };
                core.WebMessageReceived += Receive;
#if TEST
                StartTest(environment);
#endif
                core.Navigate(Page);
            } catch (Exception error) {
                if (!IsDisposed && !Disposing) {
                    Result = Program.Fail(error);
                    Close();
                }
            }
        }

        // Require the exact project path. Other GitHub Pages projects use this same host.
        static bool IsDictionary(string value) {
            Uri url;
            return Uri.TryCreate(value, UriKind.Absolute, out url) && url.UserInfo == "" &&
                String.Equals(url.GetLeftPart(UriPartial.Path), Page, StringComparison.Ordinal);
        }

        static void OpenExternal(string value) {
            Uri url;
            if (!Uri.TryCreate(value, UriKind.Absolute, out url) || url.UserInfo != "" ||
                !url.IsDefaultPort || url.Scheme != "https") return;
            if ((url.Host == "docs.google.com" && url.AbsolutePath.StartsWith("/spreadsheets/", StringComparison.Ordinal))
                || url.GetLeftPart(UriPartial.Path) == "https://seiryu1318.github.io/forest-lexicon/mobile.html") {
                try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
                catch (System.ComponentModel.Win32Exception) { }
            }
        }

        static string LocalData(string file, int maxLength) {
#if TEST
            return file == "device.txt" ? "dummy-abcdefghijklmnopqrstuvwx0123456789" : "[1]";
#else
            try {
                var path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".private", file);
                if (File.Exists(path) && new FileInfo(path).Length <= maxLength)
                    return File.ReadAllText(path).Trim();
            } catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return "";
#endif
        }

        void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            var core = browser.CoreWebView2;
            if (!IsDictionary(e.Source) || !IsDictionary(core.Source)) return;
            switch (e.WebMessageAsJson) {
                case "\"forest:ready\"":
                    var key = LocalData("device.txt", 2048);
                    var json = new JavaScriptSerializer { MaxJsonLength = Int32.MaxValue };
                    core.PostWebMessageAsJson(json.Serialize(new {
                        type = "forest:ready", topmost = TopMost,
                        token = Regex.IsMatch(key, @"\A[A-Za-z0-9_-]{16,1024}\z") ? key : "",
                        seed = LocalData("seed.json", 4194304)
                    }));
                    break;
                case "\"forest:toggle\"":
                    TopMost = !TopMost;
                    core.PostWebMessageAsJson("{\"type\":\"forest:topmost\",\"topmost\":" +
                        (TopMost ? "true}" : "false}"));
                    break;
#if TEST
                case "\"test:ok\"":
                    CompleteTest();
                    break;
#endif
            }
        }
        protected override void OnFormClosed(FormClosedEventArgs e) {
            if (wake != null) wake.Unregister(null);
            base.OnFormClosed(e);
        }
    }
}
