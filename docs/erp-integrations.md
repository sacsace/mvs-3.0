# MVS ERP 연동

## Power BI 미수 송장

DB 관리자가 [미수 송장 뷰 스크립트](../sql-queries/power-bi-receivables.sql)를 실행할 때 승인된 테넌트 ID, 회사 ID, 해당 회사 전용 뷰 이름을 psql 변수로 지정한다. 조회 전용 보고서 계정에는 `mvs_reporting` 스키마의 `USAGE`와 해당 뷰의 `SELECT`만 부여한다. Power BI PostgreSQL 연결에서 해당 뷰를 선택한다.

`invoice_total`은 MVS 회계 통계의 결제 상태 기준으로 선별한 미수 송장의 총액이다. 부분 수금 잔액을 계산하려면 수금 배분 데이터가 필요하다. 연체 구간은 조회일과 송장 만기일을 기준으로 계산하며, 가져오기 모드에서는 데이터 새로 고침 시 갱신된다.

## Azure 증빙 OCR

서버 환경 변수 `AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT`와 `AZURE_DOCUMENT_INTELLIGENCE_KEY`를 모두 설정하면 자동전표 증빙 업로드에서 Azure 송장 모델을 사용한다. 지원 이미지와 추출 가능한 텍스트가 거의 없는 PDF를 설정된 Azure 리소스로 전송한다. 기존 자동전표 검토 흐름에 추출 텍스트를 전달한다.

설정이 없으면 기존 OCR 흐름을 사용한다. 활성화 전 테스트용 GST 송장에서 GSTIN, HSN/SAC, 금액과 세액이 제대로 읽히는지 확인한다.

## IRP 포털 발급 결과 가져오기

전자세금계산서에서 내부 승인된 송장의 **IRN**을 눌러 제출 JSON을 내려받고, 공식 IRP 포털에서 발급한다. 발급에 성공한 결과를 JSON으로 내려받아 같은 송장의 **발급 결과 가져오기**에서 선택한다.

서버 환경 변수 `GST_IRP_VERIFY_PUBLIC_KEY_FILE`에 발급에 사용하는 IRP의 운영 서명 검증용 PEM 공개키 또는 PEM 인증서 파일 경로를 지정한다. 공개키는 해당 IRP가 배포하는 자료에서 가져온다. 이 방식에는 GSP API 인증 정보가 필요하지 않으며 IRP 로그인은 공식 포털에서 진행한다.

서버는 서명과 송장 번호, GSTIN, 날짜, 문서 유형, 금액을 대조한 뒤 IRN과 접수 정보를 저장한다. 이전 전표에 승인 시점의 IRP 작성 데이터가 저장되어 있지 않으면 제출 JSON을 내려받거나 발급 결과를 가져올 수 없다.
