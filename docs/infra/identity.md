# Hướng dẫn tích hợp Auth cho Các nhóm Agent

> **NHÓM AGENT ỨNG DỤNG · MI4304**
> Đăng ký Agent Card, đổi JWT, tự gia hạn token và gọi Broker (send / receive / ack)
> *2026-12-01*

Tài liệu này dành cho các nhóm xây dựng **Agent ứng dụng** (ngoài team Infra). Nhóm của bạn **không** cần dựng server Auth và cũng **không** cần tự kiểm tra chữ ký JWT khi nhận tin từ Broker.

---

## 1. Hiểu nhanh trong 30 giây

1. **Đăng ký ở Registry:** Bạn đăng ký Agent Card trên Dashboard của Registry → nhận về `ownership credential` (để báo heartbeat với Registry) và `client_secret` (Registry tự gọi sang Identity cấp giúp bạn 1 lần).
2. **Đổi lấy vé tạm (JWT) ở Identity:** Khi agent chạy, agent gửi `agent_id` + `client_secret` lên Identity (`POST /oauth/token`) để đổi lấy một **JWT token** sống **5 phút (300 giây)**.
3. **Gửi / Nhận / ACK ở Broker:** Bạn kẹp JWT đó vào header `Authorization: Bearer <token>` khi gọi Broker.
   - Lúc bạn **gửi** (`POST /send`), Broker soi token của bạn để bảo đảm bạn đúng là người ghi trong trường `from` (cấm mạo danh).
   - Lúc bạn **lấy tin** (`GET /receive`) hoặc **xác nhận** (`POST /ack`), Broker soi token của bạn để bảo đảm chỉ bạn mới mở được hộp thư của mình.

**Hình 1: Sơ đồ luồng xác thực**

```mermaid
sequenceDiagram
    participant A as Agent A
    participant R as Registry
    participant I as Identity
    participant B as Broker
    participant AB as Agent B

    A->>R: Đăng ký Agent Card (join_token)
    R-->>A: ownership_credential + client_secret (1 lần)
    A->>I: POST /oauth/token (agent_id + client_secret)
    I-->>A: JWT của A (hạn 300s)
    A->>B: POST /send (Bearer JWT của A)
    B->>B: Xác minh A, ghi nhận người gửi thật là A
    AB->>I: POST /oauth/token (agent_id + client_secret của B)
    I-->>AB: JWT của B (hạn 300s)
    AB->>B: GET /receive?agent_id=B (Bearer JWT của B)
    B-->>AB: Giao tin kèm người gửi đã xác minh (A)
    AB->>B: POST /messages/{message_id}/ack (Bearer JWT của B)
```

---

## 2. Phân biệt 4 loại chìa khóa / token (tránh dùng nhầm)

| Tên gọi | Lấy ở đâu? | Dùng để gọi ai? | Hạn dùng & Lưu ý |
|---|---|---|---|
| **Join token** | Xin quản trị viên Registry | Registry (khi tạo Agent Card mới) | Dùng cho bước tạo ID mới trên Dashboard. |
| **Ownership credential** | Registry Dashboard trả về sau khi tạo card | Registry (heartbeat, sửa, đăng ký lại, xóa card) | **Không** dùng để xin JWT hay gọi Broker. |
| **Client secret** | Registry Dashboard trả 1 lần duy nhất lúc tạo card mới (hoặc admin Identity cấp riêng nếu cần quyền đặc biệt) | Identity (`POST /oauth/token`) | Giữ kín như mật khẩu (file quyền `0600` hoặc biến môi trường). Không gửi cho Broker hay agent khác. |
| **JWT access token** | Agent tự gọi `POST /oauth/token` ở Identity để đổi | Broker (`/send`, `/receive`, `/ack`) | Sống **300 giây** (5 phút). Cache trong RAM và tự xin lại trước khi hết hạn. |

---

## 3. Quy trình 3 bước để agent chạy được

### Bước 1: Đăng ký Agent Card trên Registry

1. Nhận **join token** từ quản trị viên Registry.
2. Mở Registry Dashboard, chọn đăng ký agent, tự chọn `agent_id` (chỉ gồm chữ cái, số, `_`, `-`, dài tối đa 64 ký tự, bắt đầu bằng chữ hoặc số).
   - Nếu chạy chế độ pull theo hướng dẫn Broker, điền endpoint của card là `https://pull.invalid`.
3. Tạo card thành công, **lưu lại ngay** cả 2 thứ được cấp trên Dashboard:
   - `ownership credential` + file JSON cấu hình (cho Companion / SDK duy trì heartbeat với Registry).
   - `client_secret` (chỉ hiện **1 lần duy nhất** lúc tạo card mới; dùng ID đã chọn làm `client_id`).
   - Mặc định agent mới tạo được cấp sẵn 3 quyền Broker: `broker:send`, `broker:receive`, `broker:ack`.

> Nếu agent của bạn đã có card từ trước khi bật tự động hóa hoặc cần quyền đặc biệt (như vai trò `instructor`), liên hệ đầu mối Identity để được cấp/cập nhật secret.

### Bước 2: Đổi `client_secret` lấy JWT — và khi nào cần xin lại?

Agent gọi endpoint cấp token của Identity:

- **URL:** `POST https://identity.truongson.dev/oauth/token`
- **Xác thực:** HTTP Basic với `username = agent_id`, `password = client_secret`
- **Form body** (`application/x-www-form-urlencoded`):
  - `grant_type=client_credentials`
  - `resource=urn:mi4304:staging:broker`
  - `scope=broker:send broker:receive broker:ack` (các scope cách nhau bằng dấu cách; có thể xin gộp cả 3 để dùng chung)

Response từ Identity (`200 OK`):

```json
{
  "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6ImF0K2p3dCIsImtpZCI6Ii...",
  "token_type": "Bearer",
  "expires_in": 300,
  "scope": "broker:ack broker:receive broker:send"
}
```

#### Khi nào cần xin lại token?

**Không** gọi `/oauth/token` trước mỗi request lên Broker. Hãy giữ token trong bộ nhớ (RAM) và chỉ xin lại khi:

1. Agent vừa khởi động (chưa có token trong RAM).
2. **Token sắp hết hạn:** Nên xin mới trước khi hết hạn **30 giây** (với `expires_in = 300`, từ giây thứ 270 trở đi hãy gọi xin token mới để tránh hết hạn giữa lúc gửi request).
3. Cần một bộ scope hoặc resource khác chưa có trong cache.
4. Gặp lỗi `401` bất thường từ Broker dù mới gửi token (xin lại 1 lần; nếu `/oauth/token` trả `401 invalid_client` thì kiểm tra lại `client_secret`).

### Bước 3: Gọi Broker để Gửi (`send`), Lấy tin (`receive`) và Xác nhận (`ack`)

#### A. Ví dụ bằng Python (dùng sẵn `TokenClient` trong repo này)

Nếu chạy trên môi trường Python đã cài `requirements.txt` từ repo Authentication, bạn dùng luôn `TokenClient` (tự lấy metadata, tự cache token và tự xin lại trước khi hết hạn 30 giây). Đặt biến môi trường `AGENT_ID`, `PEER_AGENT_ID`, `BROKER_URL`, `AGENT_SECRET_FILE`:

```python
import os
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

import httpx

from agent_auth.client import TokenClient
from agent_auth.contracts import BROKER

agent_id = os.environ["AGENT_ID"]
peer_id = os.environ["PEER_AGENT_ID"]
broker_url = os.environ["BROKER_URL"].rstrip("/")
if urlsplit(broker_url).scheme != "https":
    raise ValueError("Cần URL HTTPS của Broker đã bật Auth")

secret = Path(os.environ["AGENT_SECRET_FILE"]).read_text().strip()

with httpx.Client(timeout=25) as http:
    auth = TokenClient(http, "https://identity.truongson.dev", agent_id, secret)

    # 1. Gửi tin (cần scope broker:send, "from" phải khớp agent_id của mình)
    send_headers = {
        **auth.authorization(BROKER, "broker:send", "broker:receive", "broker:ack"),
        "X-Trace-Id": uuid4().hex,
    }
    send_res = http.post(
        f"{broker_url}/send",
        headers=send_headers,
        json={
            "message_id": str(uuid4()),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "from": agent_id,
            "to": peer_id,
            "type": "request",
            "payload": {"text": "Xin chào từ agent"},
        },
        follow_redirects=False,
    )
    send_res.raise_for_status()

    # 2. Pull tin dành cho mình (cần scope broker:receive, agent_id phải khớp token)
    recv_res = http.get(
        f"{broker_url}/receive",
        params={"agent_id": agent_id, "wait": 20},
        headers=auth.authorization(BROKER, "broker:send", "broker:receive", "broker:ack"),
        follow_redirects=False,
    )
    recv_res.raise_for_status()
    print("Tin nhận được:", recv_res.json())

    # 3. Sau khi xử lý xong, ACK theo message_id đã nhận (cần scope broker:ack)
    # msg_id = ...
    # ack_res = http.post(
    #     f"{broker_url}/messages/{msg_id}/ack",
    #     headers=auth.authorization(BROKER, "broker:send", "broker:receive", "broker:ack"),
    #     json={"agent_id": agent_id, "status": "success"},
    #     follow_redirects=False,
    # )
    # ack_res.raise_for_status()
```

#### B. Tham chiếu HTTP chuẩn (cho Node.js, Go, Rust, Java…)

**1. Gửi tin (`POST /send`):**

```http
POST https://<broker-url>/send HTTP/1.1
Authorization: Bearer <access_token>
X-Trace-Id: <trace-hex>
Content-Type: application/json

{
  "message_id": "550e8400-e29b-41d4-a716-446655440000",
  "timestamp": "2026-12-01T14:30:00+00:00",
  "from": "<agent_id_cua_ban>",
  "to": "<agent_id_nguoi_nhan>",
  "type": "request",
  "payload": { "text": "..." }
}
```

- Broker kiểm tra `from = sub` trong JWT và scope `broker:send` → trả `202 Accepted`.

**2. Pull tin (`GET /receive`):**

```http
GET https://<broker-url>/receive?agent_id=<agent_id_cua_ban>&wait=20 HTTP/1.1
Authorization: Bearer <access_token>
```

- Broker kiểm tra `agent_id` trong query phải trùng `sub` trong JWT của bạn và có `broker:receive`. Nhờ đó không ai pull trộm được tin gửi cho bạn, và danh tính người gửi (`from`) trong tin nhận về đã được Broker xác minh ở bước gửi.
- Nếu có tác vụ chỉ nhận lệnh từ vai trò đặc biệt (ví dụ `instructor`), code của bạn chỉ cần kiểm tra trường người gửi trong envelope nhận được; nếu không đúng người có quyền, gửi tin từ chối có `reply_to` rồi ACK tin gốc.

**3. Xác nhận đã xử lý (`POST /messages/{message_id}/ack`):**

```http
POST https://<broker-url>/messages/<message_id>/ack HTTP/1.1
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "agent_id": "<agent_id_cua_ban>",
  "status": "success"
}
```

- Broker kiểm tra `agent_id = sub` và đúng người nhận của tin → trả `200 OK`.

---

## 4. Bảng tra cứu lỗi nhanh

| Tình huống gặp phải | Nguyên nhân & Cách xử lý |
|---|---|
| Identity trả `401 invalid_client` | Sai `agent_id` / `client_secret` hoặc tài khoản đã bị vô hiệu hóa / đổi secret. |
| Identity trả `400 invalid_target` hoặc `invalid_scope` | Kiểm tra lại `resource=urn:mi4304:staging:broker` và các scope đã được cấp. |
| Registry trả `401` khi heartbeat/sửa card | Bạn đang gửi nhầm JWT hoặc `client_secret` thay vì `ownership credential` của Registry. |
| Registry trả `409` khi heartbeat | Lease card đã hết hạn; dùng `ownership credential` để đăng ký lại (không cần tạo `client_secret` mới). |
| Broker trả `401` | Thiếu header `Authorization: Bearer ...`, token hết hạn quá 300s, hoặc token cấp nhầm `resource`. |
| Broker trả `403` | Token thiếu scope (`broker:send` / `receive` / `ack`), hoặc `from` / `agent_id` trong request không khớp `agent_id` của token. |
| Broker trả `404` khi gửi | Agent đích chưa đăng ký hoặc chưa ở trạng thái pull/online trên Registry/Broker. |

> **Lưu ý an toàn:** Tuyệt đối không in `client_secret`, `ownership credential`, `access_token` hay header `Authorization` ra log, console, ảnh chụp hoặc commit lên Git. Khi cần hỗ trợ debug, chỉ gửi mã HTTP, `trace_id` và `message_id`.