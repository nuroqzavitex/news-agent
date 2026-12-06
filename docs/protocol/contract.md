# Contract giữa các agent: News Agent (team_10)

Bản đề xuất để chốt với cả lớp. Tài liệu ghi đúng những gì `team_10_news` đang làm trong code. Khi các nhóm
thống nhất điểm nào khác đi, nhóm mình sẽ sửa code theo và cập nhật tài liệu này.

- Mục 1–5 là phần **mọi agent** nên theo, để agent nào cũng gọi được agent nào.
- Mục 6–7 là capability News Agent **cung cấp** và **cần dùng** của nhóm khác.
- Mục 8 là cách News Agent nối với các nhóm hạ tầng (Team 1–4), theo tài liệu các nhóm đã công bố trong
  [`docs/infra/`](../infra/).
- Mục 9 là các câu hỏi còn mở.

## 1. Agent Card

Mỗi agent đăng ký với Registry (Team 1) bằng một Agent Card. Card cũng trả ở `GET /card`.

```json
{
  "agent_id": "team_10_news",
  "group_id": "team_10",
  "domain": "news",
  "capabilities": ["news_search", "news_summary", "sentiment", "trending_topics"],
  "endpoint": "https://news.team10.example",
  "status": "online",
  "version": "1.0.0"
}
```

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `agent_id` | string | Duy nhất trong cả lớp, dạng `team_<số nhóm>_<domain>` |
| `group_id` | string | `team_<số nhóm>` |
| `domain` | string | `news`, `finance`, `weather`… |
| `capabilities` | string[] | Tên capability, dạng `snake_case` |
| `endpoint` | string | URL gốc **public**, không có dấu `/` ở cuối. Các path ở mục 2 nối vào sau URL này |
| `status` | `online` \| `degraded` \| `offline` | `degraded` = vẫn trả lời nhưng một phụ thuộc đang lỗi |
| `version` | string | semver |

## 2. Endpoint bắt buộc

| Method | Path | Trả về |
|---|---|---|
| GET | `/card` | Agent Card |
| GET | `/health` | `{"status": "online" \| "degraded" \| "offline", ...}`. HTTP 503 khi `offline` |
| POST | `/messages` | Nhận một Envelope `type=request`, trả **đồng bộ** một Envelope `response` hoặc `error` |

`/health` của News Agent có thêm `uptime_s`, `deps` (db, redis, crawler, llm, registry, broker, identity, tracer),
`modes` và `faults`. Các agent khác chỉ cần có `status`.

`POST /messages` là đường gọi thẳng giữa hai agent. Qua Broker của Team 2 (mục 8.2), Envelope được gửi bằng
`POST /send` và nhận bằng `GET /receive`, còn reply đi về thành một tin riêng có `reply_to`. Broker chỉ giữ một phần
các trường, nên vài trường đi theo cách khác (mục 8.2). Quy tắc dedup và retry ở mục 5 áp dụng cho cả hai đường.

## 3. Message Envelope

```json
{
  "message_id": "m-6f1c…",
  "conversation_id": "conv-91ab…",
  "trace_id": "tr-0d3e…",
  "from": "team_05_finance",
  "to": "team_10_news",
  "type": "request",
  "capability": "news_summary",
  "reply_to": null,
  "payload": {"query": "giá vàng"},
  "token": "<token do Team 3 cấp cho team-05-finance>",
  "timestamp": 1793495337.37
}
```

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| `message_id` | có | Duy nhất. **Retry phải giữ nguyên** để bên nhận dedup |
| `conversation_id` | có | Một câu hỏi của người dùng = một conversation, có thể gồm nhiều message |
| `trace_id` | có | Truyền nguyên cho mọi message phát sinh từ cùng một yêu cầu, để Team 4 dựng lại đường đi |
| `from`, `to` | có | `agent_id` của bên gửi và bên nhận |
| `type` | có | `request` \| `response` \| `final` \| `error` |
| `capability` | khi `request` | Reply giữ nguyên giá trị này |
| `reply_to` | khi reply | Bằng `message_id` của request. Bên gửi bỏ qua reply có `reply_to` không khớp |
| `payload` | có | Object JSON, có thể rỗng `{}` |
| `token` | khi `request` gọi thẳng | Token của bên gửi, xem mục 4. Qua Broker thì không có (mục 8.2) |
| `timestamp` | có | Unix time, đơn vị **giây** (số thực) |

Quy tắc reply:

- Giữ nguyên `conversation_id`, `trace_id`, `capability`. Đặt `reply_to = message_id` của request và đảo `from`/`to`.
- Reply có `message_id` mới và không cần `token`, vì reply đi về trên chính kết nối HTTP của request.
- Lỗi: `type=error`, `payload = {"error": "<mã>", "message": "<mô tả cho người đọc>"}`.

## 4. Xác thực

**Qua Broker (cách các nhóm dùng trong lớp).** Theo tài liệu Identity của Team 3 ([`identity.md`](../infra/identity.md)):

- Mỗi agent dùng `agent_id` và **Identity Client Secret** (tải về lúc đăng ký trên Registry) để xin JWT ở
  `POST https://identity.truongson.dev/oauth/token`, với `resource=urn:mi4304:staging:broker` và
  `scope=broker:send broker:receive broker:ack`. JWT sống 300 giây; News Agent giữ trong RAM và xin lại khi còn
  30 giây.
- JWT đi trong header `Authorization: Bearer` khi gọi Broker, **không** nằm trong Envelope. Broker kiểm tra `from`
  trùng với danh tính trong JWT khi gửi, và `agent_id` trùng khi kéo tin hay ACK.
- Vì vậy bên nhận **không** tự kiểm tra token: `from` của tin kéo từ Broker là người gửi đã được Broker xác minh.
- Chỉ gửi JWT qua **HTTPS**. Broker hiện chạy ở địa chỉ HTTP và chưa kiểm tra JWT, nên News Agent chưa gửi JWT và
  `from` chưa được xác minh, cho tới khi Team 2 công bố địa chỉ HTTPS (mục 9).

**Gọi thẳng `POST /messages`** (chạy local, hoặc các nhóm thử với nhau không qua Broker):

- Mỗi request mang `token` của **bên gửi** trong Envelope.
- Bên nhận validate token và kiểm tra danh tính trong token **trùng** với `from`. Token hợp lệ của agent khác vẫn bị
  từ chối, để không ai mạo danh được agent khác.
- Thiếu token, token sai, token hết hạn hoặc `from` giả: HTTP 401, `error=unauthorized`.
- Khi dịch vụ xác thực không trả lời được: token đã validate thành công trong 60 giây qua vẫn được nhận, token lạ bị
  từ chối.
- JWT của Team 3 cấp cho Broker (`aud` là Broker), không dùng để gọi thẳng agent khác. Khi chạy với Identity thật,
  News Agent chỉ nhận tin qua Broker và từ chối token trên đường gọi thẳng.

Token cho đường gọi thẳng có dạng
`base64url({"sub": "<agent_id>", "exp": <unix giây>}) + "." + base64url(HMAC-SHA256(secret, phần trước dấu chấm))`,
ký bằng secret dùng chung (`LOCAL_SHARED_SECRET`). Code tham khảo: `backend/app/adapters/local/identity.py`.

## 5. Lỗi, retry và idempotency

| `error` | HTTP | Khi nào | Bên gửi có nên retry? |
|---|---|---|---|
| `bad_request` | 400 | Envelope sai, capability không hỗ trợ, payload không hợp lệ (message nói rõ trường nào) | Không |
| `unauthorized` | 401 | Xem mục 4 | Không (lấy token mới rồi gửi lại thì được) |
| `internal` | 500 | Lỗi bên trong khi xử lý | Có |
| `unavailable` | 503 | Đang quá tải, hoặc message cùng `message_id` đang được xử lý | Có, sau một khoảng chờ |
| `timeout` | 504 | Capability chạy quá giới hạn (News Agent: 8 giây) | Có |

**Idempotency.** Bên nhận dedup theo `message_id`:

- Message trùng với một message đã xử lý xong: trả lại **đúng reply cũ**, không xử lý lại.
- Message trùng với một message đang xử lý: chờ tối đa bằng thời gian timeout, hết thời gian thì trả `unavailable`.
- Lỗi tạm thời (`timeout`, `internal`) không được lưu làm reply, nên retry sau đó sẽ được xử lý lại từ đầu.

**Khi News Agent gọi agent khác**, để các nhóm biết agent của mình cần nhanh tới đâu:

- Gọi thẳng: mỗi lần gửi chờ tối đa **2,5 giây**, một câu hỏi của người dùng có hạn chót tổng **12 giây**.
- Qua Broker: mỗi lần gửi chờ reply tối đa **20 giây**, hạn chót tổng **45 giây** (mục 8.2).
- Hết thời gian, lỗi mạng hoặc reply không đọc được: retry **1 lần** sau 0,5 giây, giữ nguyên `message_id`.
  Reply `type=error` thì không retry.
- Với `stock_price`, News Agent hỏi **2 agent song song** để so giá. Agent nào lỗi thì chuyển sang agent kế tiếp
  có cùng capability. Không còn agent nào thì câu trả lời ghi rõ là thiếu phần đó.

## 6. Capability News Agent cung cấp

Tin lấy từ RSS của VnExpress, Tuổi Trẻ, Thanh Niên, Dân trí, VietnamNet và CafeF (mã nguồn: `vnexpress`, `tuoitre`,
`thanhnien`, `dantri`, `vietnamnet`, `cafef`), cập nhật mỗi 10 phút. Mã bài có dạng `a_<số>`. Thời gian theo
ISO 8601 có múi giờ.

Khi chưa có Gemini (hoặc Gemini lỗi), mọi capability vẫn trả lời bằng phương án không dùng LLM. Trường
`generated_by` hoặc `method` cho biết kết quả được tạo bằng cách nào.

### 6.1 `news_search`

| Request | Kiểu | Mặc định | Giới hạn |
|---|---|---|---|
| `query` | string | bắt buộc | 1–500 ký tự |
| `limit` | int | 10 | 1–50 |
| `from_date`, `to_date` | `YYYY-MM-DD` | không lọc | |
| `sources` | string[] | mọi nguồn | mã nguồn ở trên |
| `mode` | `keyword` \| `semantic` \| `hybrid` | `hybrid` | `semantic`/`hybrid` cần Gemini, không có thì tự về `keyword` |

```json
{
  "results": [
    {"id": "a_123", "title": "…", "snippet": "…", "url": "https://…", "source": "cafef",
     "published_at": "2026-11-08T08:30:00+07:00", "score": 0.82, "sentiment": "negative"}
  ],
  "count": 37,
  "freshness": "2026-11-08T08:50:00+07:00",
  "mode_used": "keyword"
}
```

`freshness` là lần crawl thành công gần nhất. `mode_used` là chế độ thật sự đã dùng. `sentiment` có thể là `null`.

Bài phải chứa mọi từ khoá trong `query`. Nên gửi từ khoá **có dấu**: `"giá vàng"` chỉ khớp đúng "giá vàng". Gửi
không dấu (`"gia vang"`) vẫn tìm được, nhưng sẽ khớp cả "gia đình", "choáng váng". Quy tắc này áp dụng cho cả `query`
của `news_summary` và `sentiment`.

### 6.2 `news_summary`

| Request | Kiểu | Mặc định | Giới hạn |
|---|---|---|---|
| `query` | string | bắt buộc | 1–500 ký tự |
| `limit` | int | 8 | 1–20 bài dùng để tóm tắt |
| `max_words` | int | 150 | 20–500 |

```json
{
  "summary": "…",
  "key_points": ["…", "…"],
  "sources": [{"id": "a_1", "url": "https://…", "source": "tuoitre"}],
  "generated_by": "gemini-3.5-flash-lite",
  "confidence": 0.7
}
```

`generated_by` là tên model, `extractive` (ghép câu từ bài gốc, không có LLM) hoặc `none` (không có bài nào khớp, khi
đó `sources` rỗng).

### 6.3 `sentiment`

Gửi **đúng một** trong ba trường `query`, `text` (tối đa 5000 ký tự), `article_ids` (tối đa 200 mã).
`window` (mặc định `7d`, dạng `<số>h` hoặc `<số>d`) giới hạn thời gian khi hỏi theo `query`.

```json
{"label": "negative", "score": -0.21, "breakdown": {"positive": 3, "neutral": 10, "negative": 7},
 "window": "7d", "n_articles": 20}
```

`score` nằm trong [-1, 1]. Với `text`, kết quả có thêm `method` (`llm` hoặc `lexicon`), `window` là `null` và
`n_articles` là 0.

### 6.4 `trending_topics`

| Request | Kiểu | Mặc định | Giới hạn |
|---|---|---|---|
| `window` | string | `24h` | `<số>h` hoặc `<số>d` |
| `limit` | int | 10 | 1–50 |
| `category` | string | mọi chuyên mục | ví dụ `kinh-te`, `tong-hop` |

```json
{"topics": [{"topic": "giá vàng", "count": 34, "delta_pct": 120, "sample_article_ids": ["a_9", "a_12"]}]}
```

`delta_pct` là mức tăng số bài so với khoảng thời gian liền trước, dài bằng `window`. Chủ đề được xếp theo mức
đột biến so với tần suất thường ngày, nên cụm từ lúc nào cũng xuất hiện sẽ không lọt vào danh sách.

## 7. Capability News Agent cần từ nhóm khác

Agent nào đăng ký các capability dưới đây sẽ được News Agent tự tìm qua Registry và gọi khi câu hỏi cần.
Nếu nhóm bạn đặt tên hoặc schema khác, báo nhóm mình để thống nhất.

| Capability | Request | Response mong đợi | News Agent nhớ trong |
|---|---|---|---|
| `stock_price` | `{"symbol": "TCB"}` (mã 3 chữ in hoa) | `{"symbol", "price", "currency", "as_of", "confidence"}` | 15 phút |
| `weather` | `{"location": "Hà Nội"}` | `{"location", "temperature_c", "condition", "as_of", "confidence"}` | 30 phút |

- `as_of`: Unix giây. `confidence`: 0–1, không gửi thì News Agent coi là 0,5.
- Hai agent báo giá khác nhau thì News Agent giữ cả hai, đánh dấu xung đột, và câu trả lời nêu rõ ai báo giá nào.
- Có thể gửi thêm trường khác. News Agent lưu nguyên `payload`.

## 8. Kết nối với các nhóm hạ tầng

News Agent gọi hạ tầng qua 4 interface (`backend/app/ports.py`). Mỗi interface có một bản local để chạy một mình
(Registry đọc file YAML, Broker gọi HTTP thẳng, Identity ký HMAC, trace chỉ ghi vào DB của mình) và một bản remote,
chọn bằng biến `*_MODE=remote`.

| Nhóm | Tài liệu | Bản remote |
|---|---|---|
| Team 1, Registry | [`registry.md`](../infra/registry.md) (v1.7) | `adapters/remote/registry.py` |
| Team 2, Broker | [`broker.md`](../infra/broker.md) | `adapters/remote/broker.py`, `agent/inbox.py` |
| Team 3, Identity | [`identity.md`](../infra/identity.md) | `adapters/remote/identity.py` |
| Team 4, Observability | chưa có | Chưa có, trace chỉ ghi local |

Ba nhóm đều dùng mô hình **Broker Pull**: agent chỉ gọi ra ngoài, không cần IP public hay mở cổng, nên News Agent
chạy được trên laptop. Máy chạy phải bật trong lúc các nhóm khác cần gọi tới.

### 8.1 Registry (Team 1)

- **Đăng ký** làm một lần trên Dashboard của Team 1 bằng Join Token, với Endpoint là `https://pull.invalid` (nhận tin
  qua Broker). Đăng ký xong tải 3 file: cấu hình JSON, ownership credential và Identity Client Secret. Cả 3 để ngoài
  repo.
- **Giữ ONLINE**: chương trình **Companion** của Team 1 chạy cạnh agent, kiểm tra `GET /health` của News Agent
  (`http://127.0.0.1:8008/health`) và gửi heartbeat 10 giây một lần. Hết lease (30 giây) agent thành `UNREACHABLE`.
  Team 1 cấm chạy hai cơ chế heartbeat cho cùng một ID, nên ở chế độ remote News Agent **không** gửi heartbeat.
- **Tìm agent**: `GET /v1/agents?capability=<tên>`, không cần token. Mặc định chỉ trả agent đang `ONLINE`.
- Agent Card của Team 1 khác mục 1 ở vài chỗ, adapter chuyển đổi khi đọc:

| Mục 1 (contract này) | Registry Team 1 |
|---|---|
| `group_id` | không có, suy từ `agent_id` (`team_08_text` → `team_08`) |
| không có | `name`, `description`, `registered_at`, `last_heartbeat`, `lease_expires_at` |
| `status`: `online` / `degraded` / `offline` | `ONLINE` / `SUSPECT` / `UNREACHABLE` / `UNREGISTERED`, đọc lần lượt là `online`, `degraded`, `offline`, `offline` |
| `endpoint`: URL gốc, nối thêm `/messages` | Agent nhận tin qua Broker ghi `https://pull.invalid`, không gọi thẳng được |

### 8.2 Broker (Team 2)

Broker chuyển tin **bất đồng bộ, kiểu kéo về**.

| API | Dùng để |
|---|---|
| `POST /send` | Gửi một tin. Trả 202 khi broker đã nhận; gửi lại cùng `message_id` không tạo tin mới. 404 khi người nhận chưa đăng ký |
| `GET /receive?agent_id=<id>&wait=20` | Kéo tin về, chờ tối đa 20 giây nếu chưa có |
| `POST /messages/{message_id}/ack` | Báo xử lý xong: `{"agent_id": "...", "status": "success" \| "failed"}`. `failed` hoặc không ACK thì broker giao lại sau vài giây |

**Envelope qua Broker.** Broker chỉ giữ các trường `message_id`, `conversation_id`, `timestamp`, `from`, `to`,
`type`, `reply_to`, `payload` và bỏ các trường khác. Phần còn lại của mục 3 đi như sau:

| Mục 3 | Qua Broker |
|---|---|
| `capability` | Trong payload của request: `{"capability": "news_search", "query": "giá vàng"}` |
| `trace_id` | Header `X-Trace-Id` khi gửi; Broker trả lại trong trường `trace_id` của mỗi tin kéo về |
| `type=error` | Broker không nhận `error`. Gửi `type=response` với payload `{"error": "<mã>", "message": "..."}` (chỉ hai khóa này) |
| `token` | Bỏ. JWT đi trong header `Authorization` (mục 4) |
| `timestamp` (Unix giây) | Chuỗi ISO 8601 có múi giờ, ví dụ `2026-12-01T14:30:00+00:00` |

Ví dụ một request gửi tới News Agent qua Broker:

```json
{
  "message_id": "550e8400-e29b-41d4-a716-446655440000",
  "conversation_id": "conv-91ab",
  "timestamp": "2026-12-01T14:30:00+00:00",
  "from": "team_05_finance",
  "to": "team_10_news",
  "type": "request",
  "payload": {"capability": "news_summary", "query": "giá vàng", "max_words": 120}
}
```

News Agent trả lời bằng một tin mới `type=response`, `reply_to` là `message_id` ở trên, giữ nguyên
`conversation_id` và `X-Trace-Id`.

Với News Agent, điều này có nghĩa:

- **Nhận tin** (`agent/inbox.py`): một vòng lặp kéo tin từ `/receive`, đưa request vào đúng luồng xử lý của
  `POST /messages` (dedup, capability, log, trace; bỏ bước kiểm tra token, xem mục 4), gửi reply bằng `/send`, rồi
  ACK `success`. Reply lỗi cũng ACK `success`, vì gửi lại không đổi được kết quả. Chỉ khi không gửi được reply thì ACK
  `failed`; lần giao lại, phần dedup (mục 5) trả reply đã lưu thay vì xử lý lại.
- **Gửi tin**: gửi bằng `/send`, rồi chờ tin về có `reply_to` bằng `message_id` đã gửi. Cùng hộp thư đó chứa cả
  request của nhóm khác lẫn reply cho mình; vòng lặp nhận tin chuyển reply cho lời gọi đang chờ qua Redis. Retry giữ
  nguyên `message_id`.
- **Thời gian**: chỉ riêng đường đi qua Broker đã vài giây, nên mỗi lần gửi chờ reply tối đa 20 giây, hạn chót tổng
  45 giây (mục 5).
- Hiện chưa gọi thẳng `POST /messages` khi Broker lỗi: các agent trong lớp đăng ký `https://pull.invalid`, nên không có
  endpoint để gọi thẳng.

### 8.3 Khi hạ tầng lỗi

- Registry lỗi: dùng danh sách agent đã biết từ trước.
- Identity lỗi: JWT còn hạn vẫn dùng được; hết hạn thì gửi qua Broker thất bại và được retry như mục 5.
- Broker lỗi: vòng lặp nhận tin thử lại sau 1, 2, 5, 10 rồi 30 giây. Lời gọi agent khác thất bại, câu trả lời ghi rõ
  phần nào thiếu.
- Observability lỗi: trace vẫn ghi local.

## 9. Câu hỏi còn mở

Đã có câu trả lời từ tài liệu hạ tầng: `agent_id` do agent tự đặt theo dạng `team_<số nhóm>_<tên>`, đăng ký với
Team 1 bằng Join Token. Agent bị coi là `UNREACHABLE` khi hết lease 30 giây. Broker chuyển tin bất đồng bộ (mục 8.2).
Xác thực do Broker làm bằng JWT của Team 3 (mục 4).

Còn mở:

1. **Broker**: địa chỉ **HTTPS** đã bật kiểm tra JWT là gì? Tài liệu Identity cấm gửi JWT qua HTTP, mà Broker hiện chỉ
   có `http://103.81.84.102:8080`.
2. **Observability**: định dạng event có theo OpenTelemetry không? Các agent nên đẩy event theo lô hay từng event?
3. **Broker**: tin không được ACK thì broker giữ bao lâu, giao lại tối đa mấy lần?
4. **Payload qua Broker**: các nhóm có đồng ý đặt `capability` trong payload và báo lỗi bằng
   `{"error", "message"}` như mục 8.2 không? Tài liệu hạ tầng để các nhóm tự thống nhất payload.
5. `type=final` dùng khi nào? News Agent hiện chưa gửi. `/messages` chỉ nhận `type=request`, còn reply `final`
   được coi như `response`.
6. Giới hạn tần suất: mỗi agent được gọi agent khác bao nhiêu request mỗi phút?

## Thử nhanh

Khi News Agent đang chạy (`docker compose up`), gửi một message như agent khác:

```bash
cd backend
uv run python -m scripts.send news_summary '{"query": "giá vàng"}'
uv run python -m scripts.send news_search '{"query": "lãi suất"}' --dup        # gửi 2 lần cùng message_id
uv run python -m scripts.send news_search '{"query": "x"}' --spoof             # mạo danh: 401
```

`uv run python -m scripts.demo` chạy lần lượt 7 kịch bản nghiệm thu (spec §12) và kiểm tra từng bước.
