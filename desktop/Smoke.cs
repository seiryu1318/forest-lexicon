#if TEST
using System;
using System.IO;
using System.Text;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace ForestLexicon {
    sealed partial class DictionaryWindow {
        readonly Timer timeout = new Timer { Interval = 14000 };
        protected override bool ShowWithoutActivation { get { return true; } }
        const string TestPage = @"<!doctype html><meta charset=utf-8><link rel=icon href=data:,><script>
            const w = window.chrome.webview;
            let step = 0;
            w.addEventListener('message', ({data}) => {
                if (step === 0 && data.type === 'forest:ready' && data.token === 'dummy-abcdefghijklmnopqrstuvwx0123456789' &&
                    data.seed === '[1]' && data.topmost === false) {
                    step = 1; w.postMessage('forest:toggle');
                } else if (step === 1 && data.type === 'forest:topmost' && data.topmost === true) {
                    step = 2; w.postMessage('forest:toggle');
                } else if (step === 2 && data.type === 'forest:topmost' && data.topmost === false) {
                    step = 3; w.postMessage('test:ok');
                }
            });
            w.postMessage('forest:ready');
        </script>";
        void StartTest(CoreWebView2Environment environment) {
            Result = 2;
            if (!IsDictionary(Page) || IsDictionary(Page + ".html") ||
                IsDictionary("http://seiryu1318.github.io/forest-lexicon/pc.html") ||
                IsDictionary("https://seiryu1318.github.io/elsewhere/pc.html") ||
                IsDictionary("https://seiryu1318.github.io.example.org/forest-lexicon/pc.html"))
                throw new ApplicationException("URL validation failed.");
            var core = browser.CoreWebView2;
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All,
                CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested += delegate(object _, CoreWebView2WebResourceRequestedEventArgs e) {
                e.Response = environment.CreateWebResourceResponse(
                    new MemoryStream(Encoding.UTF8.GetBytes(IsDictionary(e.Request.Uri) ? TestPage : "")),
                    200, "OK", "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
            };
            Width = 410;
            timeout.Tick += delegate { Console.Error.WriteLine("Smoke test timed out."); Close(); };
            timeout.Start();
        }
        void CompleteTest() {
            timeout.Stop();
            if (TopMost) throw new ApplicationException("TopMost not cleared.");
            Result = 0;
            Console.WriteLine("PASS: WebView2 native launch, URL checks, dummy pairing + seed, TopMost on/off.");
            BeginInvoke((Action)Close);
        }
    }
}
#endif
