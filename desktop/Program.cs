using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("자체 표현 사전")]
[assembly: AssemblyProduct("자체 표현 사전")]
[assembly: AssemblyVersion("1.0.0.0")]

namespace ForestLexicon {
    static class Program {
        internal const string Title = "자체 표현 사전";
        internal static string Profile;
        internal static string Loader;
        internal static EventWaitHandle ActivateWindow;

        [STAThread]
        static int Main() {
            try {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
#if TEST
                Profile = Path.Combine(Path.GetTempPath(), "LexiconTest-" + Guid.NewGuid().ToString("N"));
                return Run();
#else
                Profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "ForestLexicon");
                bool created;
                using (ActivateWindow = new EventWaitHandle(false, EventResetMode.AutoReset,
                    @"Local\ForestLexicon-3367BB34-7659-4F0C-B0DB-0AFD2986868D", out created)) {
                    if (!created) {
                        ActivateWindow.Set();
                        return 0;
                    }
                    return Run();
                }
#endif
            } catch (Exception error) {
                return Fail(error);
            }
        }

        static byte[] Resource(string name) {
            using (var input = typeof(Program).Assembly.GetManifestResourceStream(name))
            using (var bytes = new MemoryStream()) {
                input.CopyTo(bytes);
                return bytes.ToArray();
            }
        }

        static int Run() {
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs e) {
                var name = new AssemblyName(e.Name).Name;
                if (name == "Microsoft.Web.WebView2.Core" || name == "Microsoft.Web.WebView2.WinForms")
                    return Assembly.Load(Resource(name + ".dll"));
                return null;
            };
            // Resolve the signed DLL in this user's profile, never in a shared or working folder.
            var buffer = Resource("WebView2Loader.dll");
            using (var hash = System.Security.Cryptography.SHA256.Create()) {
                Loader = Path.Combine(Profile, "Runtime", BitConverter.ToString(hash.ComputeHash(buffer)).Replace("-", ""));
                Directory.CreateDirectory(Loader);
                var path = Path.Combine(Loader, "WebView2Loader.dll");
                if (!File.Exists(path) || !System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(path), buffer))
                    File.WriteAllBytes(path, buffer);
            }
            foreach (var file in new[]{"LICENSE.txt","NOTICE.txt"})
                File.WriteAllBytes(Path.Combine(Loader, file), Resource(file));
            return ShowWindow();
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        static int ShowWindow() {
            using (var window = new DictionaryWindow()) {
                Application.Run(window);
                return window.Result;
            }
        }

        internal static int Fail(Exception error) {
#if TEST
            Console.Error.WriteLine(error);
#else
            MessageBox.Show("앱을 시작하지 못했습니다. Microsoft Edge WebView2 설치 상태를 확인해 주세요.\n"
                + error.GetType().Name, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
#endif
            return 1;
        }
    }
}
