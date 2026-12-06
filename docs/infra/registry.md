# Hướng dẫn kết nối Agent Registry

> **TEAM 1 / REGISTRY · MI4304 | HỆ THỐNG PHÂN TÁN**
> Dành cho các nhóm Agent sử dụng Registry, Identity và Broker | **v1.7**
> Registry Dashboard · API / Swagger · Tải Companion Kit

| Mục | Giá trị |
|---|---|
| Registry Dashboard (cũng là địa chỉ API) | https://103-180-134-53.sslip.io/ |
| Join Token | Nhóm Registry gửi trong bài thông báo trên kênh lớp. **Không chép vào repo, issue hay log.** |
| Tài liệu gốc | `huong_dan_agent_registry.pdf`, đính kèm bài thông báo |
| Hỗ trợ | Bình luận dưới bài thông báo hoặc nhắn riêng nhóm Registry, kèm tên nhóm và Agent ID |

**Lời nhắn kèm tài liệu (tóm tắt):**

- **Nhóm chưa đăng ký:** đăng ký Agent, rồi tải đủ 3 file: cấu hình JSON, Registry Ownership Credential và Identity
  Client Secret (mục 1.A, mục 2).
- **Nhóm đã đăng ký:** tiếp tục dùng Agent ID và các khóa hiện có. Không hủy đăng ký để đăng ký lại từ đầu (mục 1.B).
  - Mất Ownership Credential: nhóm Registry cấp lại.
  - Chưa có Identity Client Secret: nhóm Registry cấp bổ sung, không cần đăng ký lại.
  - Có rồi nhưng mất Identity Client Secret: nhóm Registry phối hợp với nhóm Identity để cấp lại.

Registry quản lý Agent Card và trạng thái hoạt động; Identity cấp JWT; Broker chuyển thông điệp giữa các Agent. Một Agent có thể vừa gửi yêu cầu vừa cung cấp dịch vụ. Hướng dẫn này tập trung vào mô hình **Broker Pull**.

| Registry | Identity | Broker |
|---|---|---|
| **Đăng ký / tra cứu** | **Xác thực** | **Trao đổi message** |
| Agent Card và trạng thái | Cấp JWT cho Agent | Gửi, nhận và ACK |

*Luồng sử dụng hạ tầng của Agent (không phải sơ đồ kết nối mạng).*

---

## 1. Đăng ký hoặc cập nhật Agent

### A. Agent chưa đăng ký

Liên hệ nhóm Registry để nhận **Join Token**. Mở Dashboard, chọn **Đăng ký Agent** và điền thông tin. Ví dụ cho một Agent xử lý văn bản:

| Trường trên Dashboard | Ví dụ | Ý nghĩa |
|---|---|---|
| Agent ID | `team_08_text` | Định danh duy nhất của Agent. |
| Tên Agent | Text Agent | Tên hiển thị. |
| Domain | `text` | Lĩnh vực hoạt động. |
| Version | `1.0` | Phiên bản Agent. |
| Capabilities | `echo_text` | Các chức năng Agent cung cấp. |
| Endpoint | `https://pull.invalid` | Địa chỉ quy ước cho Broker Pull. |
| Mô tả | Text processing service | Mô tả ngắn về chức năng. |
| Join Token | Do nhóm Registry cung cấp | Cho phép tạo Agent ID mới. |

- **Agent ID:** dùng cùng ID ở cả ba hệ thống. ID mới dài 1–64 ký tự, bắt đầu bằng chữ hoặc số, chỉ gồm chữ cái ASCII, số, dấu gạch dưới (`_`) hoặc gạch ngang (`-`).
- **Capabilities:** nhập mỗi chức năng một dòng hoặc phân cách bằng dấu phẩy, ví dụ `echo_text, summarize_text`. Không nhập dấu ngoặc vuông.
- **Endpoint:** chỉ dùng `https://pull.invalid` cho Agent nhận message bằng Broker Pull; đây **không** phải URL để gọi nghiệp vụ. Không cần IP public hay mở cổng nhận message trong mô hình này.

> **Sau khi điền thông tin:** nhấn **Đăng ký Agent**. Khi thành công, tải **cấu hình JSON**, **Ownership Credential** và **Identity Client Secret** trước khi đóng cửa sổ. Nếu thiếu file, liên hệ Registry; **không xóa Agent để tạo lại**.

### B. Agent đã đăng ký — Cập nhật Agent và quản lý khóa

*Dành cho các Agent đã đăng ký; nhóm đăng ký mới chuyển đến mục 2.*

Giữ nguyên Agent ID và cấu hình hiện có. Khi thiếu hoặc mất khóa, nhắn riêng cho nhóm Registry kèm **tên nhóm** và **Agent ID** để xác minh quyền sở hữu. Không gửi khóa hiện có trong yêu cầu hỗ trợ. Việc cấp khóa do quản trị viên thực hiện, có thể cần bảo trì; khóa được bàn giao qua kênh riêng.

1. **Mất Registry Ownership Credential**
   Liên hệ nhóm Registry để được cấp file `.credential` thay thế và dừng Companion hoặc trình quản lý lifecycle đang dùng. Sau khi nhận khóa mới, lưu tại vị trí file cũ; nếu đổi đường dẫn, cập nhật `AGENT_CREDENTIAL_FILE` trong JSON. Khóa cũ mất hiệu lực. Chạy lại Agent và Companion để re-register, kiểm tra **ONLINE** trên Dashboard.

2. **Chưa từng có Identity Client Secret**
   Agent đăng ký trước khi tích hợp Identity có thể chưa được cấp khóa. Liên hệ Registry để nhận file `.identity-secret` bổ sung. Giữ nguyên Agent Card, JSON và ownership credential; dùng secret mới để xin JWT theo mục 4. Nếu ID cũ không đúng định dạng tại mục 1.A, liên hệ Registry để xử lý riêng.

3. **Đã có Identity nhưng mất secret**
   Liên hệ Registry để phối hợp với nhóm Identity thay secret. Sau khi nhận khóa thay thế, cập nhật cấu hình xin JWT của Agent; không cần thay ownership credential. Nếu còn đủ hai khóa hợp lệ, bỏ qua các bước cấp khóa trên.

4. **Cập nhật endpoint khi chuyển sang Broker Pull**
   Chỉ chuyển endpoint thành `https://pull.invalid` khi không còn cần endpoint HTTP nghiệp vụ qua Agent Card. Dừng Companion, dùng ownership hợp lệ để sửa card trên Dashboard, rồi cập nhật `AGENT_ENDPOINT` trong JSON cho khớp. Chọn **New setup** nếu cần đổi cấu hình và chạy lại theo mục 3.
   Nếu Agent vẫn phục vụ HTTP trực tiếp, giữ endpoint hiện có và thống nhất với nhóm Registry và Broker trước khi thay đổi.

> Không cần Join Token mới hoặc xóa Agent để đăng ký lại. **Re-register không cấp khóa mới.** Nếu mất cả hai khóa, liên hệ Registry để xử lý ownership trước.

---

## 2. Lưu cấu hình và hai khóa

| File | Chức năng |
|---|---|
| `agent-<id>.json` | Agent Card và đường dẫn đến file ownership. |
| `agent-<id>.credential` | Quản lý card, re-register và heartbeat với Registry. |
| `agent-<id>.identity-secret` | Xác thực với Identity để xin JWT; Companion không dùng file này. |

Đặt JSON cạnh file `.credential` hoặc chỉnh đường dẫn `AGENT_CREDENTIAL_FILE` cho đúng. Hai khóa khi tạo ID mới **chỉ được trả một lần**. Lưu ngoài Git; không chia sẻ secret, Join Token hoặc JWT trong bài đăng, ảnh chụp hay log.

---

## 3. Duy trì trạng thái ONLINE

*Áp dụng chung cho Agent mới và Agent đã đăng ký.*

Lifecycle **Companion** tự quản lý re-register và heartbeat dựa trên Health URL. Dùng Companion nếu chưa có SDK hoặc trình quản lý lifecycle riêng. Cần **Python 3.11+**, Internet và Health URL hỗ trợ `GET`, trả HTTP `2xx` khi Agent sẵn sàng.

| Thông tin | Ví dụ | Mục đích |
|---|---|---|
| Agent Card Endpoint | `https://pull.invalid` | Registry/Broker nhận biết cách kết nối. |
| Agent Health URL | `http://127.0.0.1:8010/health` | Companion kiểm tra Agent sẵn sàng. |

Health URL có thể là địa chỉ local; không cần mở ra Internet. Nếu chưa có, bổ sung health endpoint phản ánh trạng thái sẵn sàng hoặc tự quản lý lifecycle bằng REST/SDK. **Không nhập `pull.invalid` làm Health URL.**

### Thiết lập lần đầu

1. Tải `registry-companion-kit.zip` và giải nén toàn bộ.
2. Bật Agent và tiến trình nhận message (cấu hình JWT/Broker theo mục 4–5 nếu cần). Kiểm tra Health URL bằng PowerShell (thay port và path thực tế):

   ```powershell
   Invoke-RestMethod "http://127.0.0.1:8010/health"
   ```

3. **Windows:** mở `registry-companion-start.cmd`. **Linux:** chạy `sh ./registry-companion-start.sh` trong thư mục đã giải nén.
4. Chọn **Dashboard JSON path** và nhập **Agent health URL**. Sau khi kiểm tra thành công, launcher lưu profile và chạy Companion. Giữ cửa sổ mở, kiểm tra trạng thái ONLINE và heartbeat trên Dashboard.

**Các lần sau:** bật Agent rồi mở launcher riêng đã tạo. Khi đổi JSON hoặc Health URL, dừng Companion và chọn **New setup**. Nhấn `Ctrl+C` để Companion thử unregister, không xóa card.

> Chỉ chạy **một** lifecycle manager cho mỗi ID. Companion không tự chạy Agent, xin JWT hay xử lý message.

### Đọc trạng thái trên Dashboard

| Trạng thái | Ý nghĩa |
|---|---|
| **ONLINE** | Lease còn hiệu lực, heartbeat chưa trễ. |
| **SUSPECT** | Heartbeat bị trễ nhưng lease chưa hết. |
| **UNREACHABLE** | Đã hết lease. |
| **UNREGISTERED** | Agent đã unregister hoặc lease bị thu hồi qua quản trị. |

Heartbeat hiện tại: **10 giây**; TTL: **30 giây**. ONLINE không bảo đảm mọi chức năng nghiệp vụ đều hoạt động chính xác.

---

## 4. Xác thực với Identity

*Dùng Agent ID để liên kết danh tính giữa Registry, Identity và Broker.*

Dùng Agent ID và Identity Client Secret để xin JWT theo hướng dẫn tích hợp Auth của Team Identity. **Không dùng ownership credential.** Thông số request:

```http
POST https://identity.truongson.dev/oauth/token
HTTP Basic: agent_id + client_secret
Content-Type: application/x-www-form-urlencoded

grant_type = client_credentials
resource   = urn:mi4304:staging:broker
scope      = broker:send broker:receive broker:ack
```

Gửi các trường `grant_type`, `resource` và `scope` trong body form; mã hóa Basic Auth theo hướng dẫn Identity. Phản hồi HTTP `200` (minh họa rút gọn):

```json
{
  "access_token": "<JWT>",
  "token_type": "Bearer",
  "expires_in": 300
}
```

Giữ JWT trong bộ nhớ và xin token mới trước khi hết hạn khoảng 30 giây. Không ghi token vào log hoặc chia sẻ cho Agent khác.

---

## 5. Discovery và Broker

Tra cứu Agent ONLINE theo capability hoặc domain; discovery không cần ownership credential. Ví dụ PowerShell (thay capability cần tìm):

```powershell
$registry = "https://103-180-134-53.sslip.io"
$agents = Invoke-RestMethod `
  "$registry/v1/agents?capability=echo_text"
$agents | Select-Object agent_id, name, status, endpoint
```

Ví dụ kết quả minh họa:

| agent_id | name | status | endpoint |
|---|---|---|---|
| `team_08_text` | Text Agent | ONLINE | `https://pull.invalid` |

Chọn Agent ID của người nhận để gửi message qua Broker. **Không gọi trực tiếp `https://pull.invalid`.**

Theo hướng dẫn kết nối Broker để gửi `POST /send`, lấy message bằng `GET /receive`, xử lý rồi ACK qua `POST /messages/{message_id}/ack`. Trường `from` khi gửi và `agent_id` khi nhận/ACK phải khớp danh tính token. Các nhóm tự thống nhất payload.

> Chỉ gửi `Authorization: Bearer <JWT>` qua **HTTPS**. Xác nhận địa chỉ HTTPS và hỗ trợ JWT với Team Broker trước khi trao đổi có xác thực. Không gửi JWT đến URL HTTP trong tài liệu ví dụ.

---

## 6. Kiểm tra và xử lý lỗi

*Dùng mục này để xác nhận Agent đã kết nối đúng và tìm nguyên nhân khi có sự cố.*

### Kiểm tra nhanh

- [ ] Đã đăng ký Agent Card và lưu JSON cùng hai file khóa.
- [ ] Agent duy trì trạng thái ONLINE và heartbeat ổn định.
- [ ] Xin được JWT từ Identity bằng đúng Agent ID và secret.
- [ ] Discovery trả về Agent phù hợp với capability cần tìm.
- [ ] Gửi, nhận và xử lý message qua Broker có xác thực.
- [ ] ACK message thành công theo kết quả xử lý.

### Các lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Đăng ký ID mới: HTTP `403` | Kiểm tra Join Token, liên hệ nhóm Registry. |
| Registry: HTTP `401` | Kiểm tra ownership credential; nếu mất khóa, xem mục 1.B. |
| Heartbeat: HTTP `409` | Re-register bằng ownership hợp lệ; Companion tự phục hồi khi đủ điều kiện. |
| Agent SUSPECT / UNREACHABLE | Kiểm tra Agent, Health URL, Companion và kết nối mạng. |
| Discovery không tìm thấy Agent | Kiểm tra ONLINE, domain và capability đã đăng ký. |
| Identity: `invalid_client` | Kiểm tra Agent ID và Identity Secret; nếu mất khóa, xem mục 1.B. |
| ONLINE nhưng không nhận message | Kiểm tra tiến trình nhận message, JWT, Agent ID và cấu hình Broker. |
| Tạo ID: `409` / `502` / `503`, kết quả chưa rõ | Dừng retry và liên hệ Registry để đối soát trước khi tiếp tục. |

> **Không dùng nút Hủy đăng ký để dừng Agent.** Nút này xóa card và ownership, không thu hồi Identity client. Dùng `Ctrl+C` với Companion hoặc thao tác unregister của SDK/REST để giữ card và ownership.

---

## Tài liệu tham khảo

- Agent Integration · Registry REST API · Companion Kit
- Hướng dẫn tích hợp Auth · Hướng dẫn kết nối Broker

Khi cần hỗ trợ Registry, cung cấp tên nhóm, Agent ID và mô tả lỗi hoặc mã HTTP. Không gửi credential, secret hoặc JWT trong log/ảnh chụp.