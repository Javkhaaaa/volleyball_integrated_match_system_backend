# Системийн шаардлагууд

Эх сурвалж: Бүлэг 3 (URD / SRS), Diplom_template_Javkhaa, М.Баяржавхлан.
Энэ файл нь test-cases.txt болон тестүүдийн анхдагч лавлагаа болж байгаа.

## Хэрэглэгчид (актор)

| Актор | Тайлбар |
|-------|---------|
| Админ (ADMIN) | Системийн үндсэн тохиргоо, хэрэглэгчийн эрх, тэмцээний бүтэц, CMS контентыг удирдана. |
| Статистикч (STATISTICIAN) | Тоглолтын event, оноо, сет, timeout, солилцоог бодит цагт бүртгэнэ. |
| Дасгалжуулагч (COACH) | Багийн бүрэлдэхүүн, тоглогчийн гүйцэтгэл, тоглолтын явц ба дараах статистикт үндэслэн дүн шинжилгээ хийнэ. |
| Үзэгч (UNASSIGNED/гадны) | Тоглолтын явц, оноо, хуваарь, үр дүн болон үндсэн статистикийг нэвтрэлгүйгээр харна. |

## Функцийн шаардлагууд (FR)

| ID | Тайлбар |
|----|---------|
| FR-1  | Хэрэглэгчийн нэр, имэйл, нууц үгээр бүртгэх, Google OAuth-аар нэвтрүүлэх. Давхардсан имэйл хориглоно. |
| FR-2  | Session-аар баталгаажуулж, role-оос хамаарч тохирох интерфэйс рүү чиглүүлэх. |
| FR-3  | Тэмцээн, баг, тоглогчийн CRUD: ADMIN-д бүрэн, COACH-д өөрийн багийн хүрээнд. |
| FR-4  | Тоглолтын lifecycle: хуваарь, эхлүүлэх, сет, дуусгах; оноог FIVB-rules-ийн дагуу тооцоолно. |
| FR-5  | Attack/Block/Serve/Reception/Set/Dig/BHE (7 төрөл)-ийг 2-step UI-аар бүртгэнэ. |
| FR-6  | Step-back (сүүлийн event-ийг буцаах) ба substitution дэмжинэ. |
| FR-7  | Live scoreboard-ыг Socket.IO-аар бодит цагт олон үзэгчид түгээнэ. |
| FR-8  | Play-by-play урсгалыг текстээр харуулна, түүхэн архивлана. |
| FR-9  | Тоглогч/багийн статистикийг Highcharts-аар dashboard-д харуулна. |
| FR-10 | PDF (pdfkit) ба Excel (xlsx) тайлан on-demand үүсгэж татна. |
| FR-11 | Cloudinary signed upload (баг лого, тоглогчийн зураг, hero/news). |
| FR-12 | Админд CMS контентыг runtime-д шинэчлэх. |
| FR-13 | Responsive: гар утас/таблет/компьютер. |

## Функцийн бус шаардлагууд (NFR)

### Гүйцэтгэл
- **NFR-P1** — Live scoreboard p95 саатал < 3s.
- **NFR-P2** — REST API p95 хариу < 500ms.
- **NFR-P3** — 1000 хүртэлх concurrent user-д алдааны түвшин < 1%.

### Аюулгүй байдал
- **NFR-S1** — Production-д HTTPS/TLS.
- **NFR-S2** — bcrypt (cost ≥ 10).
- **NFR-S3** — express-session + connect-redis.
- **NFR-S4** — RBAC дөрвөн түвшин (ADMIN/COACH/STATISTICIAN/UNASSIGNED).
- **NFR-S5** — express-rate-limit login дээр.

### Өргөтгөх чадвар
- **NFR-SC1** — 1000+ concurrent user дэмжих ёстой.
- **NFR-SC2** — Модульчилсан архитектур (statistics/viewer-ийг тусдаа сервис рүү задлах боломжтой).

### Найдвартай байдал
- **NFR-R1** — Сарын uptime ≥ 99%.
- **NFR-R2** — Өгөгдлийн сангийн backup.
- **NFR-R3** — Step-back алдаатай event-ийг буцаана.

### Ашиглахад хялбар байдал
- **NFR-U1** — Монгол хэл, responsive.
- **NFR-U2** — Tablet дээр 2-step бүртгэл хурдан.
- **NFR-U3** — Live scoreboard том фонт, ойлгомжтой.

### Засвар үйлчилгээ
- **NFR-M1** — 3-давхарга архитектур (frontend/backend/db).
- **NFR-M2** — Модульчилсан код (Auth, Tournament, Team, Match, Statistics, Report, Viewer, Content).
- **NFR-M3** — Jest unit test coverage ≥ 70%.
