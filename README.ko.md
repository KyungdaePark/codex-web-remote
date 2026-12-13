# Codex Web Remote

**웹 브라우저에서 내 컴퓨터의 Codex CLI를 원격 제어합니다.**

[English](README.md) · **한국어** · [시작하기](#시작하기) · [화면 보기](#화면-보기) · [보안](SECURITY.md)

[![데스크톱 브라우저에서 실행 중인 Codex Web Remote와 보조 화면의 모델 선택 메뉴](docs/screenshots/overview.png)](docs/screenshots/desktop.png)

다른 노트북이나 태블릿, 휴대폰에서 웹 주소를 열면 Linux 워크스테이션에서 진행 중인 Codex 대화를 이어갈 수 있습니다. 브라우저에서 결과를 읽고, 추가 지시를 보내고, 승인 요청에 답하세요. 파일과 실행 중인 프로세스, CLI 로그인은 원래 컴퓨터에 유지됩니다.

- **브라우저를 한 번만 등록합니다.** 일회용 코드를 붙여넣거나 QR을 스캔하세요. 접속하는 기기에 CLI나 전용 앱, VPN, SSH 클라이언트를 설치할 필요가 없습니다.
- **호스트의 CLI 계정을 선택합니다.** 지금 쓰는 기기의 ChatGPT 로그인을 바꾸지 않고 PC에 설정된 Codex 프로필을 전환할 수 있습니다.
- **호스트에 외부 접속용 포트를 열지 않습니다.** PC가 개인 Cloudflare 중계 서버로 먼저 연결합니다. SSH나 Codex 앱 서버를 인터넷에 직접 노출할 필요가 없습니다.

## 왜 브라우저인가요?

실험을 돌려 둔 PC에 SSH로 접속할 수 없을 때도, ChatGPT 앱과 CLI의 로그인 계정이 다를 때도 작업을 이어가고 싶었습니다. 그래서 브라우저를 PC에 등록하고, 웹 페이지에서 로컬 대화와 프로필을 직접 선택할 수 있게 만들었습니다.

[Claude Code Remote Control](https://code.claude.com/docs/en/remote-control)이나 [Google Antigravity Remote Control](https://antigravity.google/docs/remote-control/)을 써 봤다면 익숙한 방식입니다. Codex CLI용으로 만든 독립 프로젝트로, 데스크톱과 모바일 브라우저 모두에서 동작합니다. 원하면 웹앱으로 설치할 수도 있습니다.

## 주요 기능

- **여러 계정**을 각각의 `CODEX_HOME`으로 등록합니다. 프로필마다 CLI 로그인과 대화 기록을 따로 관리합니다.
- **계정 변경 후 이전 대화 찾기** · 제어 기기에서 프로필 아래의 **현재 계정**을 **모든 로컬 대화**로 바꾸세요. 선택한 프로필에 남아 있는 다른 로그인 기록도 표시됩니다. 다른 계정 대화를 이어가기 전에 현재 CLI 이메일을 확인하세요.
- **프로젝트와 대화**를 폴더별로 보거나 최근 순으로 정렬합니다. ⌘/Ctrl + K로 제목을 검색합니다. 실행 기록 탭에서 `codex exec` 기록도 확인할 수 있습니다.
- **이전 기록**은 대화 위쪽에 가까워지면 자동으로 불러옵니다. 읽던 위치는 유지되고 아래쪽 화살표로 최신 메시지로 돌아갑니다.
- **작업 제어**에서 추가 지시, 메시지 예약과 취소, 예약 실행, 작업 중단을 지원합니다.
- **질문과 승인**에 응답할 수 있습니다. 명령이나 파일 변경을 한 번 승인하거나 거절합니다. 내용이 불완전하거나 더 넓은 권한이 필요한 경우에는 PC에서 확인합니다.
- **모델과 추론 강도**는 현재 대화 설정 또는 마지막 저장값을 표시합니다. 작업이 끝나면 다음 메시지의 설정을 선택할 수 있습니다. `/status`는 모델에 메시지를 보내지 않고 대화 설정과 제공되는 사용 한도를 조회합니다.
- **기기 관리**에서 제어용 또는 보기 전용 브라우저를 등록하고, PC에서 기기별로 해제합니다.
- **웹앱 설치**와 다크 모드를 지원합니다. 브라우저 언어가 한국어면 한국어로, 그 외에는 영어로 표시됩니다.

## 화면 보기

[데스크톱 브라우저](docs/screenshots/desktop.png) · [PC에서 작업에 응답하기](docs/screenshots/browser-review.png) · [프로젝트 목록](docs/screenshots/projects.png) · [모든 로컬 대화](docs/screenshots/local-chats-ko.png) · [계정 확인](docs/screenshots/login-check-ko.png) · [폰에서 질문에 답하기](docs/screenshots/question.png) · [다크 모드](docs/screenshots/models.png)

| 브라우저 등록 | 기존 대화 이어가기 | 모델과 추론 강도 선택 |
|:---:|:---:|:---:|
| [![코드, QR 또는 사진으로 등록](docs/screenshots/pair.png)](docs/screenshots/pair.png) | [![작은 화면에서 보는 대화](docs/screenshots/phone.png)](docs/screenshots/phone.png) | [![한국어 모델 선택 화면](docs/screenshots/models-ko.png)](docs/screenshots/models-ko.png) |

실제 웹 클라이언트를 격리된 Codex 서버에 연결하고 예시 대화를 넣어 촬영했습니다. 표지의 브라우저 프레임과 `codex.example` 주소는 설명용입니다. `npm run screenshots`로 갤러리를 다시 만들 수 있습니다.

## 시작하기

Linux PC, Node.js 22.19 이상, npm, ChatGPT로 로그인한 [Codex CLI](https://developers.openai.com/codex/cli/), Workers와 SQLite 기반 Durable Objects를 사용할 수 있는 Cloudflare 계정이 필요합니다. Codex CLI와 app-server 0.177.3에서 검증했습니다.

### 1. PC 설정

`$HOME/code`는 실제 프로젝트들이 들어 있는 상위 폴더로 바꾸세요.

```bash
git clone https://github.com/KyungdaePark/codex-web-remote.git
cd codex-web-remote
npm ci
codex login status
npm run configure -- --root "$HOME/code" --label studio
```

기본 프로필은 `CODEX_HOME` 또는 `~/.codex`를 사용합니다. 여러 계정을 쓰는 경우 [프로필별 설정](docs/setup.md#multiple-profiles)을 참고하세요.

### 2. 개인 중계 서버 배포

```bash
npx wrangler login --device
npm run deploy
```

배포 명령이 고유한 Worker 이름을 정하고 해당 주소를 PC의 비공개 설정 파일에 저장합니다. 배포 전 빌드만 확인하려면 `npm run deploy -- --dry-run`을 사용하세요.

### 3. 브라우저 등록

```bash
npm run install:service
~/.local/bin/codex-web-remote status
~/.local/bin/codex-web-remote pair --view
```

접속할 컴퓨터나 모바일 기기의 브라우저에서 출력된 HTTPS 주소를 엽니다. 일회용 코드를 붙여넣고 기기 이름을 확인한 뒤 **이 브라우저 등록**을 누르세요. 카메라가 있는 기기는 **QR 스캔** 또는 **사진에서 읽기**도 가능합니다.

위 예시는 보기 전용입니다. 작업에 지시를 보내거나 승인하려면 호스트에서 `codex-web-remote pair`로 새 코드를 발급해 신뢰하는 브라우저를 등록하세요. 코드는 10분 안에 한 번 사용할 수 있고, 브라우저 등록은 90일간 유지됩니다.

아이폰에서 설치형 웹앱을 쓰려면 **먼저 홈 화면에 추가**하고 아이콘으로 실행하세요. **내 PC에 연결 → QR 스캔**으로 PC 화면의 QR을 읽으면 Safari로 이동하지 않고 등록할 수 있습니다.

[여러 프로필](docs/setup.md#multiple-profiles) · [서비스 없이 직접 실행](docs/setup.md#foreground-mode) · [기존 설치 업그레이드](docs/setup.md#upgrading-an-existing-installation)

> [!IMPORTANT]
> 제어 기기에서는 각 프로필의 로그인 이메일 전체와 다른 계정의 로컬 기록도 확인할 수 있습니다. 보기 전용 기기는 현재 계정 목록만 볼 수 있으며 이메일 일부는 가려집니다. 새 메시지는 기본적으로 읽기 전용입니다. 실행 중인 작업에 추가 지시를 보내거나 예약 메시지를 실행할 때는 기존 CLI 세션의 권한이 적용됩니다. 전체 접근이 허용된 세션이라면 별도의 승인 없이 명령을 실행할 수 있습니다.

## 연결 구조

브라우저와 PC는 각각 Cloudflare로 연결합니다. PC에서 외부로 SSH나 Codex 포트를 열 필요가 없습니다. 브라우저와 PC에서 메시지 내용을 암호화하며 중계 서버는 암호화된 내용을 전달합니다. Cloudflare가 웹 코드를 제공하고 연결 메타데이터를 볼 수 있으므로 배포 계정도 안전하게 관리하세요.

PC가 켜져 있고 온라인이어야 합니다. 오프라인 기록과 푸시 알림은 지원하지 않습니다. 별도 CLI 프로세스가 쓰기 권한을 보유한 대화는 원래 클라이언트에서 이어야 할 수 있습니다.

## 제작 이야기

> **GPT-6.3 Astra와 두 턴 만에 첫 버전을 만들었습니다.** 첫 턴에서 암호화된 기기 등록과 여러 계정을 지원하는 원격 클라이언트를 만들고, 두 번째 턴에서 프로젝트 사이드바, 이전 기록 자동 로딩, 모델과 추론 강도 선택을 추가했습니다. 앱 내 QR 스캔과 영문 UI, 설치 도구는 이후에 보완했습니다.

[설치와 문제 해결](docs/setup.md) · [보안 구조](SECURITY.md) · [테스트와 촬영 방법](docs/development.md) · [사용한 외부 라이브러리](NOTICE.md)

[Codex App Server](https://learn.chatgpt.com/docs/app-server)를 활용한 개인 프로젝트입니다. OpenAI와 제휴 관계가 없습니다.
