# 자체 표현 사전 Windows 앱

Windows x64에서 프로젝트 폴더의 `자체 표현 사전.exe`를 실행한다. 별도 설치 과정은 없으며 Microsoft Edge WebView2 런타임을 사용한다. 다시 실행하면 열려 있는 창으로 돌아간다. ‘항상 위’를 누르면 같은 창을 다른 앱보다 위에 두고, 다시 누르면 해제한다. 프로그램을 새로 시작하면 고정은 해제되어 있다.

## 기기 연결과 오프라인 사용

첫 실행에는 인터넷 연결이 필요하다. 시작 페이지를 불러오지 못하면 ‘다시 시도’를 누른다. 이후 오프라인 접속 가능 여부는 웹 앱의 서비스 워커와 이 PC의 캐시에 따라 달라진다.

실행 파일 옆 `.private` 폴더에서 `device.txt`의 기기 연결 값과 `seed.json`의 초기 데이터를 읽는다. 모두 UTF-8이다. 파일이 없으면 빈 문자열을 전달한다. 기기별 파일은 저장소에 올리거나 다른 사람에게 전송하지 않는다. 실행 파일에는 이 데이터를 포함하지 않는다.

앱 전용 WebView2 프로필은 `%LOCALAPPDATA%\ForestLexicon\WebView2`에 저장된다. 브라우저와 저장 공간이 분리되어 있다. 전송 대기 중인 내용이 있는 상태에서는 이 폴더를 삭제하지 않는다.

## 페이지와 Windows 앱 사이의 메시지

메인 프레임의 현재 주소와 메시지 발신 주소가 모두 `https://seiryu1318.github.io/forest-lexicon/pc.html` 경로와 일치할 때만 응답한다. 다른 프로젝트와 페이지를 구분하기 위해 호스트, 포트, 경로를 확인한다. 연결 값을 URL에 붙이지 않는다.

```js
const host = window.chrome?.webview;
if (host) {
  host.addEventListener("message", ({data}) => {
    if (data.type === "forest:ready") {
      // data.token은 기기 연결 문자열이고 data.seed는 초기 데이터의 JSON 문자열이다.
    }
    if (data.type === "forest:ready" || data.type === "forest:topmost") {
      // data.topmost 참·거짓 값에 맞춰 고정 버튼을 표시한다.
    }
  });
  host.postMessage("forest:ready");
  // 사용자가 고정 버튼을 누를 때 host.postMessage("forest:toggle")을 보낸다.
}
```

## 빌드와 점검

프로젝트 루트에서 PowerShell로 `./desktop/build.ps1 -Test`를 실행한다. .NET Framework 4.8의 C# 컴파일러를 사용하며, Microsoft.Web.WebView2 패키지의 버전과 SHA-256은 스크립트에 고정되어 있다. SDK의 사용 조건과 제3자 고지는 실행 파일에 내장되며 `%LOCALAPPDATA%\ForestLexicon\Runtime` 아래에 추출된다.

테스트 빌드는 별도 임시 프로필을 사용한다. 외부 페이지 요청을 예제 문서로 대체하고, 창 너비 410픽셀에서 주소 검사, 예시 기기 연결 값과 초기 데이터의 수신, 고정 및 해제를 시험한다. 테스트 빌드는 실제 기기 파일을 읽지 않는다. 점검이 끝나면 프로젝트 루트에 배포용 실행 파일을 컴파일한다.
