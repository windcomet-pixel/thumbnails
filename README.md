# HEUMS Thumbnail Studio

여러 유튜브 채널의 썸네일을 채널별 마스터 템플릿으로 빠르게 만드는 개인용 웹 앱입니다. 브라우저 안에서만 동작하며, 로그인·클라우드·AI·유튜브 API를 사용하지 않습니다.

## 설치

Node.js 20 이상이 필요합니다.

```bash
npm install
```

## 실행

```bash
npm run dev
```

브라우저에서 `http://localhost:5173`을 엽니다.

프로덕션 빌드:

```bash
npm run build
npm run preview
```

## 사용 방법

1. 처음 실행하면 `퇴사까지 D-20`, `HEUMS TV`, `나도 그런데`, `건강덕후` 채널과 기본 템플릿이 등록됩니다.
2. **채널 관리**에서 채널 설정을 수정하고, 로고·캐릭터 이미지를 직접 업로드합니다. 앱이 대체 로고나 캐릭터를 만들지 않습니다.
3. **마스터 템플릿**에서 템플릿으로 새 프로젝트를 만듭니다. 새 프로젝트에는 템플릿 복사본이 들어가므로, 이후 템플릿을 바꿔도 기존 프로젝트는 유지됩니다.
4. **썸네일 제작**에서 배경 이미지, 텍스트, 로고, 도형, 레이어를 편집합니다. 텍스트에서 구간을 선택한 뒤 부분 색상을 적용할 수 있습니다.
5. 배경 이미지를 바꿔도 텍스트와 로고 위치는 그대로입니다.
6. 편집이 멈추면 자동 저장됩니다. **저장** 후 브라우저를 새로고침하면 IndexedDB에서 프로젝트가 복원됩니다.
7. **내보내기**에서 PNG, JPG, WEBP를 실제 출력 해상도로 저장합니다. JPG와 WEBP는 품질을 조정할 수 있습니다. 화면 표시 크기와 출력 해상도는 분리되어 있습니다.
8. 대시보드의 **빠른 제작**은 채널 → 템플릿 → 배경 → 제목 → 미리보기 → 저장·다운로드 순서로 진행합니다.

### 영상에서 장면 고르기

편집기와 빠른 제작 모두에서 MP4, WEBM 등 브라우저가 재생할 수 있는 영상을 첨부할 수 있습니다. 영상 처리는 브라우저 안에서만 하며, 서버 업로드·클라우드·AI·유튜브 API는 사용하지 않습니다.

1. 편집기 왼쪽 **이미지** 탭에서 **배경 영상**을 누르거나, 빠른 제작 3단계에서 **배경 영상 업로드**를 누릅니다.
2. 미리보기와 재생 막대가 열리면 재생하거나 시점을 옮깁니다. **배경에 적용될 장면**에는 재생 버튼 없이 실제 배경 비율의 정지 화면이 따로 보이며, 시점을 바꾸면 함께 갱신됩니다. **구간 시작**과 **구간 끝**으로 볼 구간을 좁힌 뒤, 아래 장면 목록에서 순간을 고를 수 있습니다.
3. **이 장면을 배경으로 적용**을 누르면 그 순간의 프레임을 PNG 정지 이미지로 추출해 배경에 바로 넣습니다. 영상 클립 자체는 캔버스에 올라가지 않습니다.
4. 배경을 영상 장면으로 바꿔도 기존 텍스트와 로고 위치는 유지됩니다.
5. 기존 JPG, PNG, WEBP 이미지 업로드는 그대로 사용할 수 있습니다.

### Phase 2 기능

- **자동 저장**: 편집이 약 0.9초 동안 멈추면 저장합니다. 설정에서 끌 수 있습니다.
- **내 프로젝트**: 채널 필터, 프로젝트명·회차 검색, 제작일·수정일 정렬, 미리보기, 다시 열기, 복제, 삭제, 다운로드, 마스터 템플릿 저장.
- **A/B/C 시안**: 시안 추가·복제, 시안별 독립 편집, 나란히 비교, 모바일 크기 비교, 시안별 다운로드, 최종 시안 지정.
- **안전 영역**: 9:16에서 상단·하단·좌·우 가이드를 켜고 조절합니다. 텍스트가 위험 영역과 겹치면 경고합니다. 가이드와 경고는 내보내기 이미지에 들어가지 않습니다.
- **사용자 폰트**: 설정에서 TTF, OTF, WOFF2를 등록합니다. 기본 제공 폰트와 함께 텍스트 속성에서 선택할 수 있습니다. 내보내기 전에 사용 중인 폰트 로딩을 확인합니다.
- **백업·복원**: 채널, 프로젝트, 템플릿, 이미지, 폰트, 설정을 버전 정보가 있는 ZIP으로 저장합니다. 가져올 때 유효성을 검사하고, 덮어쓰기 전에 확인합니다.
- **이미지 효과**: Cover, Contain, 자르기, 밝기, 대비, 채도, 흐림, 투명도, 교체 후 원본 되돌리기.

### 단축키

- `Ctrl/Cmd + Z`: 실행 취소
- `Ctrl/Cmd + Shift + Z`: 다시 실행
- `Ctrl/Cmd + S`: 저장
- `Ctrl/Cmd + D`: 선택 객체 복제
- `Delete` / `Backspace`: 선택 객체 삭제
- 방향키: 1px 이동, `Shift + 방향키`: 10px 이동

입력 필드에서 글을 작성하는 동안에는 객체 편집 단축키가 동작하지 않습니다.

### 내보내기 파일명

`채널명_EP회차_프로젝트명_시안명_해상도.확장자`

예시: `퇴사까지_D-20_EP07_출근엔딩_A_1080x1920.png`

## 기술 스택

- React, TypeScript, Vite
- Tailwind CSS
- Fabric.js
- Zustand
- IndexedDB + Dexie.js
- Lucide Icons
- Pretendard
- JSZip

## 기본 제공 폰트

앱은 재배포가 허용된 무료 글꼴을 함께 제공합니다. 한글 커버리지를 우선했고, 영문·디스플레이용 글꼴도 넣었습니다. 각 글꼴 폴더에 라이선스 파일을 함께 둡니다. 글꼴 파일만 따로 판매하지 않습니다.

기존에 포함되어 있던 글꼴은 **Pretendard** 하나였습니다. 아래 목록이 현재 기본 제공 글꼴입니다.

### 한글

Pretendard, Noto Sans KR, Noto Serif KR, Nanum Gothic, Nanum Myeongjo, Nanum Pen Script, Nanum Brush Script, Nanum Gothic Coding, Black Han Sans, Do Hyeon, Jua, Gothic A1, Gowun Dodum, Gowun Batang, IBM Plex Sans KR, Song Myung, Hahmlet, Poor Story, Hi Melody, Gaegu, Sunflower, Stylish, Single Day, Dokdo, East Sea Dokdo, Gamja Flower, Kirang Haerang, Cute Font, Yeon Sung, Dongle, Gasoek One, Orbit, Black And White Picture, Grandiflora One, Moirai One, Bagel Fat One, Gugi, Gmarket Sans, Cafe24 Ssurround, Cafe24 Dangdanghae, Cafe24 Ohsquare, Cafe24 Shiningstar, Cafe24 Dongdong, Cafe24 Ssurround air, Cafe24 Oneprettynight, Cafe24 Danjunghae, Cafe24 Simplehae, Cafe24 Syongsyong, Cafe24 Ssukssuk, Cafe24 Ohsquare air

### 영문·디스플레이

Inter, Roboto, Open Sans, Lato, Montserrat, Poppins, Merriweather, Playfair Display, Oswald, Anton, Bebas Neue, Cinzel, Abril Fatface, Archivo Black, Righteous, Pacifico

### 라이선스

| 글꼴 | 라이선스 | 라이선스 파일 |
| --- | --- | --- |
| Pretendard | SIL Open Font License 1.1 | `public/fonts/pretendard/OFL.txt`, npm `pretendard` 패키지 |
| Google Fonts의 Noto, Nanum, Black Han Sans 등 위 한글·영문 글꼴 | SIL Open Font License 1.1 | 각 `public/fonts/<이름>/OFL.txt` |
| Gmarket Sans | SIL Open Font License 1.1 | `public/fonts/gmarket-sans/OFL.txt` |
| Cafe24 Ssurround, Cafe24 Dangdanghae | SIL Open Font License 1.1 | 각 폴더의 `License-*.pdf` |
| 나머지 Cafe24 글꼴 | SIL Open Font License 1.1 | 각 폴더의 `License.txt` |

Gmarket Sans는 공식 TTF를 수정하지 않고 넣었습니다. Google Fonts와 Cafe24 글꼴은 웹용 WOFF2로 서브셋했습니다. 라틴 전용 글꼴에는 한글 글리프가 없으므로, 한글 문구에는 한글 글꼴을 선택하세요.

사용자 업로드 폰트 기능은 그대로 유지됩니다.

## 프로젝트 구조

```
src/
  app/layout/          사이드바와 앱 셸
  pages/               대시보드, 편집기, 빠른 제작, 프로젝트, 템플릿, 채널, 설정
  features/canvas/     Fabric 캔버스, 표시 배율, 출력 해상도
  features/video/      영상 미리보기, 구간·시점 선택, 프레임 추출
  db/                  Dexie 스키마, 시드, 저장소, 백업
  stores/              앱 상태
  types/               Channel, Template, Project, Variant, Asset, Font, AppSettings
  lib/                 파일명, 폰트 로딩, 스냅샷, 안전 영역, 백업 ZIP
```

저장 계층은 `src/db`에 모아 두어 이후 클라우드 데이터베이스를 붙일 수 있습니다. Dexie 스키마는 버전 2입니다.

## 테스트 결과

2026-12-31에 Chromium에서 Phase 1·2 흐름을 확인했습니다. 개발 서버를 띄운 뒤 아래 명령으로 재실행할 수 있습니다.

```bash
node scripts/phase1-verify.mjs
node scripts/phase2-verify.mjs
node scripts/font-verify.mjs
node scripts/video-verify.mjs
```

### Phase 1

| 항목 | 결과 |
| --- | --- |
| 최초 실행 시 4개 채널 프리셋 | 통과 |
| 새 채널 생성 | 통과 |
| 배경 이미지 업로드 | 통과 |
| 한글 텍스트 편집 (`갑자기 주말에 출근하라고요?`) | 통과 |
| 특정 부분만 색상 변경 (`주말에 출근` → `#FFE14A`) | 통과 |
| 마스터 템플릿 저장 | 통과 |
| 템플릿으로 새 프로젝트 생성 | 통과 |
| 템플릿 수정이 기존 프로젝트를 바꾸지 않음 | 통과 |
| 배경 교체 후 텍스트 위치 유지 | 통과 |
| 프로젝트 저장 후 새로고침 복원 | 통과 |
| 1080×1920 PNG 내보내기 및 실제 픽셀 확인 | 통과 (`1080x1920`) |
| 1280×720 JPG 내보내기 및 실제 픽셀 확인 | 통과 (`1280x720`) |
| 파일명 규칙 | 통과 (`퇴사까지_D-20_EP07_출근엔딩_A_1080x1920.png`, `나도_그런데_EP01_헌팅_A_1280x720.jpg`) |
| 편집 화면과 출력 이미지의 한글·부분 색상·위치 | 통과 |
| 레이어 잠금 및 실행 취소 | 통과 |
| 입력 중 삭제 단축키 무시 | 통과 |
| 빠른 제작 저장·다운로드 | 통과 |
| 표시 크기와 출력 해상도 분리 | 통과 (편집 화면 약 41% 표시, 출력 1080×1920) |

### Phase 2

| 항목 | 결과 |
| --- | --- |
| 편집 후 자동 저장 | 통과 (`자동 저장됨`) |
| 자동 저장 후 새로고침 복원 | 통과 |
| 자르기·밝기·Cover/Contain, 교체 후 원본 유지 | 통과 (`cropX=54`, 원본 asset 복원) |
| 9:16 안전 영역 표시 | 통과 |
| 안전 영역 겹침 경고 | 통과 |
| 1080×1920 WEBP 내보내기 | 통과 (`퇴사까지_D-20_EP08_자동저장검증_A_1080x1920.webp`) |
| 안전 영역이 내보내기 이미지에 없음 | 통과 |
| A/B 시안 생성과 독립 편집 | 통과 |
| 시안 비교·모바일 크기·시안별 다운로드 | 통과 |
| 최종 시안 지정 | 통과 (`B`) |
| 사용자 TTF 폰트 등록 후 내보내기 | 통과 (`DejaVuSans.ttf`) |
| 갤러리 채널 필터·회차 검색·미리보기·다운로드·템플릿 저장 | 통과 |
| 버전 정보 ZIP 백업 | 통과 (`heums-thumbnail-studio-backup` v1) |
| 잘못된 백업 유효성 검사 | 통과 |
| 백업 복원 후 프로젝트·폰트·이미지 | 통과 |
| 복원 프로젝트 다시 열기 | 통과 |

`npm run build`도 성공했습니다.

### 기본 제공 폰트

2026-12-31에 Chromium에서 `node scripts/font-verify.mjs`로 확인했습니다. 폰트 선택 목록에 기본 글꼴 66개가 표시되고, `Noto Sans KR`와 `Black Han Sans`로 한글 `갑자기 주말에 출근하라고요?`를 내보냈으며, `Bebas Neue`로 영문 `WEEKEND SHIFT`를 내보냈습니다. 설정 화면의 사용자 폰트 업로드는 그대로입니다.

### 영상 장면 배경

짧은 테스트 영상(앞 1초 빨강, 뒤 1초 파랑 MP4 / 앞 라임, 뒤 노랑 WEBM)으로 확인했습니다.

| 항목 | 결과 |
| --- | --- |
| 편집기 영상 첨부·미리보기 | 통과 (`scene.mp4`) |
| 시점·구간 선택 | 통과 (`seek=1.5`) |
| 추출 프레임이 PNG 이미지 | 통과 (`640x360`, `image/png`) |
| 영상 배경 적용 후 텍스트 위치 유지 | 통과 (`2 layers`) |
| 캔버스에는 정지 이미지만 저장 | 통과 (`image/png 640x360`) |
| 선택한 파란 장면이 배경 픽셀로 확인 | 통과 (`rgb(0,0,253)`, 출력 `1080x1920`) |
| 기존 이미지 업로드 유지 | 통과 (`image/png`) |
| 빠른 제작 영상 첨부 | 통과 (`scene.webm`) |
| 빠른 제작 장면 배경 적용 | 통과 (`time=0.3`, 라임 장면) |
| Phase 1 검증 재실행 | 통과 (16항목) |
| Phase 2 검증 재실행 | 통과 (24항목) |

## 이후 단계

Phase 3의 클라우드 저장, 여러 기기 동기화, AI 배경·제목, 유튜브 데이터 연동은 사용자 승인 없이 연결하지 않습니다.
