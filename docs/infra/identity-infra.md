# Hướng dẫn tích hợp Auth cho Team Infra

> **TEAM INFRA · REGISTRY · BROKER · OBSERVABILITY**
> Hợp đồng Identity, tự động cấp `client_secret` cho Registry, kiểm tra JWT ở Broker và trace
> *2026-12-01*

Tài liệu này dành cho các nhóm vận hành hạ tầng dùng chung: **Registry**, **Broker** và **Observability**.

---

## 1. Bức tranh tổng thể

Identity (`https://identity.truongson.dev`) làm nhiệm vụ **cấp tài khoản và phát hành JWT** (ký `RS256`). Các dịch vụ Infra **không** gọi lại Identity ở từng request nghiệp vụ; thay vào đó, mỗi dịch vụ tự tải khóa công khai tại `/.well-known/jwks.json` (cache `60` giây) và tự kiểm tra JWT tại chỗ.

**Hình 1: Sơ đồ luồng xác thực**

```mermaid
sequenceDiagram
    participant A as Nhóm Agent
    participant R as Registry
    participant I as Identity
    participant B as Broker

    A->>R: POST /v1/agents (join_token + agent_id)
    R->>I: POST /oauth/token (scope identity:provision)
    I-->>R: JWT (aud=identity)
    R->>I: POST /clients {agent_id}
    I-->>R: client_secret (trả 1 lần)
    R-->>A: ownership_credential + client_secret
    A->>I: POST /oauth/token (agent_id + client_secret)
    I-->>A: JWT (aud=broker, hạn 300s)
    opt Cache JWKS hết hạn (60s)
        B->>I: GET /.well-known/jwks.json
        I-->>B: Tập khóa công khai RS256
    end
    A->>B: POST /send · GET /receive · POST /ack (Bearer JWT)
    B->>B: Verify chữ ký, aud, scope và sub
    B-->>A: Trả kết quả
```

---

## 2. Thông số dùng chung trên staging

| Thành phần | Giá trị |
|---|---|
| Identity Issuer | `https://identity.truongson.dev` |
| OAuth Metadata | `GET https://identity.truongson.dev/.well-known/oauth-authorization-server` |
| JWKS | `GET https://identity.truongson.dev/.well-known/jwks.json` (TTL cache đề xuất: 60 giây) |
| Token Endpoint | `POST https://identity.truongson.dev/oauth/token` (`client_secret_basic`, `grant_type=client_credentials`) |
| Auto-provision Endpoint | `POST https://identity.truongson.dev/clients` |
| Resource / Audience của Identity | `urn:mi4304:staging:identity` (scope: `identity:provision`) |
| Resource / Audience của Broker | `urn:mi4304:staging:broker` (scopes: `broker:send`, `broker:receive`, `broker:ack`) |
| Resource / Audience của Registry (đợt sau) | `urn:mi4304:staging:registry` |
| Thời hạn JWT | 300 giây (5 phút) |

### Quy tắc xác minh JWT chuẩn (áp dụng cho mọi Resource Server)

1. Yêu cầu header `Authorization: Bearer <token>`. Thiếu hoặc sai định dạng → `401`.
2. Kiểm tra JOSE header: `alg = "RS256"`, `typ` là `"at+jwt"` (hoặc `"application/at+jwt"`), có `kid` hợp lệ và từ chối nếu chứa `jku`, `jwk`, `x5u`, `x5c`, `crit`.
3. Lấy public key theo `kid` từ JWKS đã cache (hết 60 giây thì tải lại). Nếu phải tải JWKS mà không kết nối được → trả `503`. Nếu `kid` không tồn tại → `401`.
4. Xác minh chữ ký RS256 và bắt buộc đủ claims:
   - `iss = "https://identity.truongson.dev"`
   - `aud` khớp chính xác resource của dịch vụ (ví dụ `urn:mi4304:staging:broker`)
   - `iat`, `exp` hợp lệ (chưa hết hạn)
   - `sub`, `client_id`, `jti`, `scope` khác rỗng và `sub = client_id`
5. Kiểm tra quyền (`scope`) và đối chiếu danh tính (`sub`) với ID tài nguyên/hành động. Không đủ quyền hoặc lệch danh tính → `403`.

---

## 3. Hướng dẫn cho Team Registry (Tự động cấp `client_secret`)

Trong đợt tích hợp hiện tại, Registry tiếp tục giữ `X-Registry-Join-Token` (lúc tạo card mới) và `ownership credential` (cho heartbeat, PATCH, unregister, DELETE). Phần mới cần bổ sung là **tự động gọi sang Identity để cấp `client_secret` khi tạo Agent Card mới**.

### Tài khoản dịch vụ của Registry

- Admin Identity cấp riêng cho backend Registry một `client_id` (ví dụ `registry`) và `client_secret` có quyền:
  - `resource`: `urn:mi4304:staging:identity`
  - `scope`: `identity:provision`
- Registry cấu hình `IDENTITY_URL`, `REGISTRY_IDENTITY_CLIENT_ID`, `REGISTRY_IDENTITY_CLIENT_SECRET` ở backend (**tuyệt đối không để lộ ra frontend/Dashboard**).

### Luồng gọi `POST /clients` khi tạo Agent Card mới (`POST /v1/agents`)

1. Kiểm tra `X-Registry-Join-Token`, validate định dạng `agent_id` (`[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}`), và tạo Agent Card + ownership credential như hiện tại. (Chỉ thực hiện bước 2 khi **tạo mới ID**; không gọi khi `re-register` hoặc `heartbeat`.)

2. Backend Registry xin JWT của chính mình từ Identity (cache trong RAM theo hạn `300s`, xin lại trước khi hết hạn ~`30s`):

   ```http
   POST https://identity.truongson.dev/oauth/token HTTP/1.1
   Authorization: Basic <base64(REGISTRY_IDENTITY_CLIENT_ID:REGISTRY_IDENTITY_CLIENT_SECRET)>
   Content-Type: application/x-www-form-urlencoded

   grant_type=client_credentials&resource=urn:mi4304:staging:identity&scope=identity:provision
   ```

3. Backend Registry gọi `POST /clients` sang Identity:

   ```http
   POST https://identity.truongson.dev/clients HTTP/1.1
   Authorization: Bearer <registry_access_token>
   Content-Type: application/json

   {
     "agent_id": "team_01_alpha"
   }
   ```

   > **Lưu ý bảo mật:** Không truyền `scopes` trong body. Identity tự khóa cứng bộ quyền mặc định cho agent mới (`broker:send`, `broker:receive`, `broker:ack`) để tránh leo thang đặc quyền. Quyền đặc biệt (nếu có) do admin Identity cấp riêng.

4. Khi thành công, Identity trả `201 Created` (`Cache-Control: no-store`):

   ```json
   {
     "agent_id": "team_01_alpha",
     "client_id": "team_01_alpha",
     "client_secret": "<secret-ngau-nhien-chi-tra-1-lan>",
     "scopes": {
       "urn:mi4304:staging:broker": [
         "broker:ack",
         "broker:receive",
         "broker:send"
       ]
     }
   }
   ```

5. Registry trả `client_secret` này **1 lần duy nhất** về Dashboard / response đăng ký để nhóm agent tải cùng ownership credential và file cấu hình JSON. **Không lưu `client_secret` vào DB của Registry.**

### Xử lý lỗi khi gọi `POST /clients`

| HTTP từ Identity | Ý nghĩa | Cách Registry xử lý |
|---|---|---|
| `201 Created` | Đã tạo credential Broker cho `agent_id` | Trả `client_secret` về giao diện tạo card 1 lần. |
| `400 invalid_request` | Body sai hoặc `agent_id` không hợp lệ | Kiểm tra payload chỉ có duy nhất khóa `agent_id` và khớp regex. |
| `401 invalid_token` | JWT của Registry sai hoặc hết hạn | Xin lại JWT từ `/oauth/token` và kiểm tra cấu hình `REGISTRY_IDENTITY_*`. |
| `403 insufficient_scope` | Tài khoản Registry thiếu `identity:provision` | Báo admin Identity kiểm tra grant của tài khoản Registry. |
| `409 client_exists` | `agent_id` đã tồn tại trên Identity | Không ghi đè secret cũ. Nếu là `re-register`, bỏ qua bước provision; nếu tạo mới bị đụng ID, giữ nhất quán trạng thái giữa 2 bên. |
| Timeout / `5xx` | Identity tạm thời không phản hồi | Báo lỗi tạo credential cho client hoặc rollback card mới tạo để tránh card "mồ côi" không có secret. |

---

## 4. Hướng dẫn cho Team Broker

Broker dùng:

```
AUDIENCE = "urn:mi4304:staging:broker"
ISSUER   = "https://identity.truongson.dev"
JWKS_URL = "https://identity.truongson.dev/.well-known/jwks.json"
```

và cung cấp **HTTPS** cho môi trường tích hợp.

### Hợp đồng theo từng endpoint

| Route Broker | Scope bắt buộc | Quy tắc kiểm tra trước khi xử lý |
|---|---|---|
| `POST /send` | `broker:send` | `from` trong envelope phải trùng `sub` đã xác minh. Ghi danh tính `sub` đã xác minh vào envelope trước khi lưu hàng đợi. Giữ `202` và logic lọc tin trùng. |
| `GET /receive` | `broker:receive` | `agent_id` trong query phải trùng `sub` trước khi ghi nhận poll và lấy tin của ID đó. Trả envelope kèm danh tính người gửi đã xác minh và `trace_id`. |
| `POST /messages/{message_id}/ack` và `POST /ack` | `broker:ack` | `agent_id` trong body phải trùng `sub` và trùng người nhận đã lưu của message. |
| `GET /healthz` | Không yêu cầu token | Phục vụ health check. |

### Phản hồi lỗi Auth bắt buộc ở Broker

- **`401 Unauthorized`**: Thiếu Bearer token, chữ ký sai, `kid` lạ, token hết hạn, sai `iss` hoặc sai `aud`.
- **`403 Forbidden`**: Token hợp lệ nhưng thiếu scope bắt buộc, hoặc `sub ≠ from` (lúc send) / `sub ≠ agent_id` (lúc receive, ack).
- **`503 Service Unavailable`**: Cache JWKS đã hết hạn (`60s`) và Broker không tải lại được khóa từ Identity.

> *Lưu ý cho luồng Push qua webhook ở đợt sau:* nếu bật push từ Broker tới endpoint của agent nhận, hai bên cần thống nhất riêng cơ chế xác thực giữa Broker và webhook agent cũng như cách chuyển danh tính người gửi gốc đã xác minh.

---

## 5. Hướng dẫn cho Observability

- Nối log xuyên dịch vụ qua `X-Trace-Id`, `trace_id` và `message_id`.
- Ghi lại `sub` đã xác minh, tên thao tác (`provision`, `send`, `receive`, `ack`) và mã HTTP kết quả.
- **Tuyệt đối không** ghi header `Authorization`, JWT thô, `client_secret`, `ownership credential`, hay `join_token` vào log, trace hoặc error payload.

---

## 6. Checklist nghiệm thu liên nhóm (Team Infra)

1. **Tự động cấp secret:** Dùng join token tạo mới 2 agent test `A` và `B` qua Registry → Registry tự gọi `POST /clients` thành công và trả `client_secret` 1 lần về cho `A`, `B`; gọi lại với cùng ID trả `409` và không làm hỏng secret cũ.
2. **Luồng hợp lệ:** `A` đổi `client_secret` lấy JWT → `POST /send` cho `B` (`202`) → `B` đổi `client_secret` lấy JWT → `GET /receive?agent_id=B` thấy tin với người gửi đã xác minh là `A` (`200`) → `B` ACK (`200`).
3. **Ca từ chối:**
   - Gửi/pull/ACK thiếu token, token hết hạn, hoặc token sai audience → `401`.
   - `A` dùng token của `A` nhưng gửi `from: B`, hoặc pull `?agent_id=B`, hoặc ACK hộ `B` → `403`.
   - Token thiếu scope tương ứng → `403`.
4. **Trace:** Dò được cùng `trace_id` / `message_id` và danh tính `sub` ở log Broker mà không lộ token/secret.