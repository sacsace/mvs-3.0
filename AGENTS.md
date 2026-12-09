# MVS 작업 지침

## 기존 프로젝트 규칙

- 업무 데이터 삭제, 데이터 변경 후 화면 갱신, 팝업 작업에는 각각 [소프트 삭제](.cursor/rules/no-hard-delete.mdc), [즉시 갱신](.cursor/rules/realtime-ui-update.mdc), [공통 다이얼로그](.cursor/rules/unified-popup-dialogs.mdc) 규칙을 따른다.
- UI 작업에는 [기능 중심 디자인](.cursor/rules/no-ai-aesthetic-excel-first.mdc)을 적용하고, 목록 관리 페이지는 [MVS Body 디자인 표준](.cursor/rules/mvs-body-design.mdc)을 따른다.

## 작업별 Codex 스킬

- MVS 화면 구현이나 개편에는 `21st-ui-build`, 기존 화면의 UI·접근성 점검에는 `21st-ui-review`를 사용한다. 여러 디자인 방향을 요청받았을 때는 `21st-ui-explore`를 사용한다. 참고 사례는 MVS의 Material UI 컴포넌트와 테마에 맞춰 구현한다.
- 21st에서 UI 초안을 생성·수정하거나 결과 코드를 가져오는 작업에는 `21st-ai`를 사용한다. 카탈로그에서 컴포넌트·테마·템플릿을 검색하거나 가져오는 작업에는 `21st-cli-use`를 사용한다.
- 팀 라이브러리나 21st 레지스트리에 항목을 게시·관리하라는 요청에는 `21st-registry`를 사용한다. MVS 디자인 토큰을 21st 테마로 공개하라는 요청에는 `21st-design-sync`를 사용한다.
- 컴포넌트·레이아웃·테마를 설계할 때 `astryx`를 참고하고, MVS 화면은 기존 Material UI 컴포넌트와 테마로 구현한다. 신규 페이지의 시각 방향을 설계하거나 Hallmark 사용을 요청받았을 때는 `hallmark`를 사용한다.
- 아키텍처, 업무 흐름, 데이터 모델을 다이어그램으로 요청받았을 때는 `diagram-design`을 사용한다.
- 사용자 안내문이나 문서 초안을 자연스럽게 다듬는 작업에는 `humanizer`를 사용한다. 제품 용어와 문서의 의미를 유지한다.

스킬은 Codex에서 제공되는 이름으로 사용한다. 프로젝트 의존성은 구현에 필요한 경우에만 변경한다.

## 로컬 플러그인 설치

- MVS 작업에 사용할 로컬 플러그인과 독립 실행 도구는 `D:/AI/<도구명>/`에 도구별 폴더를 만들어 설치한다.

## 로컬 모델 도구

- MVS의 모델 파인튜닝이나 Unsloth Studio 작업을 요청받으면 `D:/AI/Unsloth/.venv/Scripts/unsloth.exe`를 기본 실행 경로로 사용한다. 특정 실험에서 가상환경을 지정하면 그 환경을 사용한다.
