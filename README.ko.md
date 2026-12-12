# Codex Pocket

[English](README.md) · **한국어** · [설치 가이드](docs/setup.md) · [보안](SECURITY.md)

[![데스크톱 대화 화면과 휴대폰의 모델 선택 화면](docs/screenshots/overview.png)](docs/screenshots/desktop.png)

**PC에서 시작한 Codex 작업을 휴대폰에서 이어가세요.** 실행 중인 대화에 지시를 추가하고, 변경 내용을 확인하고, 다음 메시지를 예약할 수 있습니다. 프로젝트와 CLI 로그인은 PC에 그대로 남습니다.

작업용 PC에 SSH로 접속할 수 없을 때가 있었습니다. 휴대폰의 ChatGPT 계정과 PC에서 Codex를 실행하는 계정도 자주 달랐습니다. 그래서 브라우저를 PC에 직접 등록하고, 그때 필요한 CLI 프로필을 선택할 수 있는 웹앱을 만들었습니다.

> **GPT-6.3 Astra와 두 턴 만에 첫 버전을 만들었습니다.** 첫 턴에서 암호화된 기기 등록과 여러 계정을 지원하는 원격 클라이언트를 만들고, 두 번째 턴에서 프로젝트 사이드바, 이전 기록 자동 로딩, 모델과 추론 강도 선택을 추가했습니다. 앱 내 QR 스캔과 영문 UI, 설치 도구는 이후에 보완했습니다.

## 휴대폰 화면

| 앱 안에서 기기 등록 | 기존 대화 이어가기 | 모델과 추론 강도 선택 |
|:---:|:---:|:---:|
| [![QR 또는 사진으로 등록](docs/screenshots/pair.png)](docs/screenshots/pair.png) | [![휴대폰 대화 화면](docs/screenshots/phone.png)](docs/screenshots/phone.png) | [![한국어 모델 선택 화면](docs/screenshots/models-ko.png)](docs/screenshots/models-ko.png) |

[PC 전체 화면](docs/screenshots/desktop.png) · [프로젝트 목록](docs/screenshots/projects.png) · [질문에 답변하기](docs/screenshots/question.png) · [다크 모드](docs/screenshots/models.png)

실제 앱을 격리된 Codex 서버에 연결하고 예시 대화를 넣어 촬영했습니다. `npm run screenshots`로 같은 구성의 화면을 만들 수 있습니다.

## 주요 기능

- **여러 계정**을 각각의 `CODEX_HOME`으로 등록합니다. 휴대폰에서 ChatGPT 계정을 바꾸지 않고 PC의 CLI 프로필을 선택할 수 있습니다.
- **프로젝트와 대화**를 폴더별로 보거나 최근 순으로 정렬합니다. ⌘/Ctrl + K로 제목을 검색합니다. 실행 기록 탭에서 `codex exec` 기록도 확인할 수 있습니다.
- **이전 기록**은 대화 위쪽에 가까워지면 자동으로 불러옵니다. 읽던 위치는 유지되고 아래쪽 화살표로 최신 메시지로 돌아갑니다.
- **작업 제어**에서 추가 지시, 메시지 예약과 취소, 예약 실행, 작업 중단을 지원합니다.
- **질문과 승인**에 응답할 수 있습니다. 명령이나 파일 변경을 한 번 승인하거나 거절합니다. 내용이 불완전하거나 더 넓은 권한이 필요한 경우에는 PC에서 확인합니다.
- **모델과 추론 강도**는 현재 대화 설정 또는 마지막 저장값을 표시합니다. 작업이 끝나면 다음 메시지의 설정을 선택할 수 있습니다. `/status`는 모델에 메시지를 보내지 않고 대화 설정과 제공되는 사용 한도를 조회합니다.
- **기기 관리**에서 제어용 또는 보기 전용 브라우저를 등록하고, PC에서 기기별로 해제합니다.
- **웹앱 설치**와 다크 모드를 지원합니다. 브라우저 언어가 한국어면 한국어로, 그 외에는 영어로 표시됩니다.

## 시작하기

Linux PC, Node.js 22.19 이상, npm, ChatGPT로 로그인한 [Codex CLI](https://developers.openai.com/codex/cli/), Workers와 SQLite 기반 Durable Objects를 사용할 수 있는 Cloudflare 계정이 필요합니다. Codex CLI와 app-server 0.177.3에서 검증했습니다.

### 1. PC 설정

`$HOME/code`는 실제 프로젝트들이 들어 있는 상위 폴더로 바꾸세요.

```bash
git clone https://github.com/KyungdaePark/codex-pocket.git
cd codex-pocket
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

### 3. 연결 서비스 시작과 기기 등록

```bash
npm run install:service
~/.local/bin/codex-pocket status
~/.local/bin/codex-pocket pair --view
```

휴대폰에서 출력된 주소를 엽니다. 아이폰에서는 **먼저 홈 화면에 추가**하고 아이콘으로 Pocket을 실행하세요. **내 PC에 연결 → QR 스캔**을 눌러 PC의 QR을 비춘 뒤 **이 브라우저 등록**을 누르면 Safari로 이동하지 않습니다. 같은 폰에 QR 사진이 있으면 **사진에서 읽기**를 사용하세요.

코드는 10분 안에 한 번 사용할 수 있습니다. 기기 등록은 90일간 유지됩니다. 위 예시는 보기 전용입니다. 제어 권한이 필요하면 `codex-pocket pair`로 새 코드를 발급하세요. 서비스 설치 없이 [직접 실행하는 방법](docs/setup.md#foreground-mode)도 있습니다.

> [!IMPORTANT]
> 제어 기기는 PC에 등록된 모든 프로필에서 작업할 수 있습니다. 새 메시지는 기본적으로 읽기 전용입니다. 실행 중인 작업에 추가 지시를 보내거나 예약 메시지를 실행할 때는 기존 CLI 세션의 권한이 적용됩니다. 전체 접근이 허용된 세션이라면 별도의 승인 없이 명령을 실행할 수 있습니다.

## 연결 구조

브라우저와 PC는 각각 Cloudflare로 연결합니다. PC에서 외부로 SSH나 Codex 포트를 열 필요가 없습니다. 브라우저와 PC에서 메시지 내용을 암호화하며 중계 서버는 암호화된 내용을 전달합니다. Cloudflare가 웹 코드를 제공하고 연결 메타데이터를 볼 수 있으므로 배포 계정도 안전하게 관리하세요.

PC가 켜져 있고 온라인이어야 합니다. 오프라인 기록과 푸시 알림은 지원하지 않습니다. 별도 CLI 프로세스가 쓰기 권한을 보유한 대화는 원래 클라이언트에서 이어야 할 수 있습니다.

[설치와 문제 해결](docs/setup.md) · [보안 구조](SECURITY.md) · [테스트와 촬영 방법](docs/development.md) · [사용한 외부 라이브러리](NOTICE.md)

[Codex App Server](https://learn.chatgpt.com/docs/app-server)를 활용한 개인 프로젝트입니다. OpenAI와 제휴 관계가 없습니다.
