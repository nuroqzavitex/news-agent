# Hướng dẫn kết nối Agent Registry

**Nhóm Registry / Hệ thống phân tán** — Dành cho các nhóm phát triển Agent — Phiên bản 1.0 — 24/11/2026.

## 1. Thông tin chung

| Thành phần | Địa chỉ / chức năng |
|---|---|
| Registry Dashboard | https://103-180-134-53.sslip.io/ |
| Kiểm tra Registry | https://103-180-134-53.sslip.io/v1/health |
| Tải Companion Kit | https://github.com/HPHind110/agent-registry/releases/tag/companion-v1.0.0 |
| Tài liệu chi tiết | https://github.com/HPHind110/agent-registry/tree/main/docs |

## 2. Registry dùng để làm gì?

Registry lưu thông tin các Agent (ID, chức năng, endpoint) để Client tìm đúng Provider. Companion là chương trình chạy cạnh Agent, tự đăng ký lại và duy trì heartbeat. Registry không khởi động Agent và không chuyển tiếp request nghiệp vụ.

**Luồng thực hiện:** Chạy Agent → Đăng ký trên Dashboard → Tải JSON + credential → Chạy Companion → ONLINE → Client discovery.

## 3. Chuẩn bị trước khi bắt đầu

1. **HTTP Agent đang chạy.** Agent cần có API riêng; biết rõ business endpoint (ví dụ `/invoke`) và phương thức gọi nghiệp vụ.
2. **Health URL hoạt động.** GET trả HTTP 2xx khi Agent sẵn sàng, ví dụ `http://127.0.0.1:8010/health`; URL này dùng cho Companion trên máy Provider.
3. **Python 3.11+ và Internet.** Windows kiểm tra bằng `py -3 --version`; Linux bằng `python3 --version`. Không cần clone source Registry.
4. **Join Token.** Xin từ nhóm vận hành Registry qua kênh riêng khi tạo Agent ID mới. Không đưa token vào code hoặc gửi cho Client.

> **Phân biệt:** Health URL dùng để kiểm tra Agent; business endpoint là nơi Client gọi nghiệp vụ. Nếu Client ở máy khác, không đăng ký endpoint `127.0.0.1`.

## 4. Đăng ký Agent qua Web Dashboard

1. **Chạy Agent.** Mở thử health URL trên máy Provider; xác nhận trả kết quả 2xx. Nếu không có health endpoint, cần chuẩn bị URL kiểm tra phù hợp trước.
2. **Mở Dashboard.** Truy cập https://103-180-134-53.sslip.io/ và chọn “Đăng ký Agent”.
3. **Điền Agent Card.** Sử dụng thông tin thật của dịch vụ; ví dụ dưới chỉ là mẫu, phải thay ID, capability và endpoint.

```json
{
  "agent_id": "team_08_text",
  "name": "Text Processing Agent",
  "domain": "text",
  "description": "Dich vu xu ly van ban",
  "capabilities": ["echo_text"],
  "endpoint": "http://192.168.1.20:8010/invoke",
  "version": "1.0"
}
```

4. **Cấp Join Token (nếu là ID mới).** Nhập token được quản trị viên cấp; bấm đăng ký. Không sử dụng token để chiếm hoặc thay đổi ID đã tồn tại.
5. **Tải cả hai file.** Sau khi tạo thành công, chọn “Tải credential” và “Tải cấu hình JSON”. File credential được cấp một lần khi tạo ID.

## 5. Lưu file cấu hình an toàn

```text
agent-config/
  agent-team_08_text.json
  agent-team_08_text.credential
  companion-kit/  (sẽ tải ở bước tiếp theo)
```

Đặt JSON và credential cạnh nhau, trong thư mục riêng tư ngoài Git repository. Trường `AGENT_CREDENTIAL_FILE` trong JSON thường chứa tên file credential tương đối với vị trí file JSON.

> **Lưu ý:** Không gửi file `.credential` cho nhóm khác. Nếu Agent ID đã được đăng ký, dùng credential cũ để re-register; không tạo ID mới chỉ để khởi động lại.

## 6. Tải và chạy Registry Lifecycle Companion

1. **Tải bộ cài.** Vào [GitHub Release v1.0](https://github.com/HPHind110/agent-registry/releases/tag/companion-v1.0.0), tải `registry-companion-kit.zip`, giải nén toàn bộ vào thư mục có quyền ghi, ngoài Git.

```text
companion-kit/
  registry-companion-start.cmd
  registry-companion-start.sh
  registry_companion_launcher.py
  registry-companion.pyz
```

2. **Bật HTTP Agent.** Giữ ứng dụng đang chạy trong terminal hoặc dưới service phù hợp, sau đó mới chạy Companion.
3. **Mở launcher.** Windows: nhấp đúp `registry-companion-start.cmd`. Linux: mở Terminal tại thư mục giải nén, chạy:

```sh
sh ./registry-companion-start.sh
```

4. **Thiết lập lần đầu.** Tại “Dashboard JSON path”, chọn hoặc nhập đường dẫn file JSON. Tại “Agent health URL”, nhập URL GET trả 2xx (ví dụ `http://127.0.0.1:8010/health`).
5. **Xác nhận.** Launcher chạy bước check; nếu đạt, lưu profile, tạo launcher riêng `start-<Agent-ID>-<mã>` và tự chạy Companion.

## 7. Kết quả cần thấy

```text
[INFO] Agent health: healthy
[INFO] Ownership verified; registration ONLINE
[INFO] Heartbeat accepted.
```

Giữ cửa sổ Companion mở. Mỗi Agent ID chỉ dùng một Companion hoặc một lifecycle manager; không chạy SDK heartbeat đồng thời cho cùng ID.

## 8. Các lần khởi động tiếp theo

Bật ứng dụng Agent → nhấp đúp file `start-<Agent-ID>-<mã>.cmd` được tạo (Windows), hoặc sử dụng launcher riêng trên Linux. Không cần nhập lại JSON và health URL. Khi thay đổi JSON hoặc đường dẫn, mở launcher chung và chọn New setup.

> **Ghi nhớ:** Companion không tự khởi động HTTP Agent. Mỗi Agent có profile riêng, nhưng có thể dùng chung bộ chương trình Companion.

## 9. Kiểm tra ONLINE và heartbeat

1. **Mở Dashboard.** Tìm đúng Agent ID và kiểm tra trạng thái ONLINE.
2. **Theo dõi heartbeat.** Kiểm tra `last_heartbeat` và `lease_expires_at` có cập nhật qua vài chu kỳ hay không (mặc định heartbeat 10 giây/lần).
3. **Thử tắt / bật Agent.** Giữ Companion chạy, dừng HTTP Agent: Companion ngừng heartbeat và cố gắng unregister. Bật Agent lại: Companion tự re-register bằng credential cũ.

Kỳ vọng: ONLINE → UNREGISTERED (nếu unregister thành công) hoặc UNREACHABLE (khi lease hết) → ONLINE.

Nhấn Ctrl+C trên Companion sẽ cố gắng unregister nhưng không xóa ownership.

## 10. Client tìm Provider qua Registry

Client chỉ discovery không cần Join Token hay ownership credential. Ví dụ dưới đây chạy trên Windows PowerShell, thay `echo_text` bằng capability muốn tìm:

```powershell
$registry = "https://103-180-134-53.sslip.io"
$providers = Invoke-RestMethod "$registry/v1/agents?capability=echo_text"
$providers | Select-Object agent_id, status, endpoint
```

Kết quả mong đợi: danh sách Provider ONLINE có capability cần tìm. Nếu không có Agent phù hợp, API trả mảng rỗng `[]`. Ví dụ dùng capability `echo_text`; thay bằng capability thực tế đã đăng ký.

Có thể kiểm tra trạng thái cụ thể theo ID:

```powershell
Invoke-RestMethod "$registry/v1/agents/team_08_text/status" |
  Format-List agent_id, status, last_heartbeat, lease_expires_at
```

## 11. Sau discovery: gọi API nghiệp vụ

1. **Lấy endpoint.** Client chọn Provider trong danh sách trả về, đọc endpoint từ Agent Card; không hard-code địa chỉ.
2. **Gọi theo contract của Provider.** Dùng đúng method (GET/POST), dữ liệu JSON, business token và định dạng response mà nhóm Provider công bố.
3. **Kiểm tra từ máy Client.** Nếu Client ở laptop khác, endpoint phải truy cập được qua mạng; localhost/127.0.0.1 chỉ dùng khi chạy cùng máy.

> **Phạm vi:** Registry chỉ làm registration, discovery và lifecycle. Không chuyển tiếp business requests. Nếu dùng Broker Pull, tuân theo hướng dẫn của nhóm Broker; marker `https://pull.invalid` không phải URL để gọi trực tiếp.

## 12. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| 403 khi tạo Agent ID | Kiểm tra Join Token được cấp; gửi token riêng tư, không ghi vào Agent Card. |
| 401 khi re-register/start | Kiểm tra ownership credential đúng ID và `AGENT_CREDENTIAL_FILE` trong JSON. |
| check: Agent health unavailable | Bật Agent, kiểm tra host/port và health URL GET trả HTTP 2xx. |
| Đăng ký xong nhưng UNREACHABLE | Cần chạy Companion hoặc lifecycle manager gửi heartbeat; chỉ đăng ký Web chưa đủ. |
| Card differs / JSON đã thay đổi | Đối chiếu thông tin Dashboard và JSON; cấu hình lại bằng New setup. |
| Companion báo trùng instance | Không chạy hai Companion/SDK lifecycle cho cùng Agent ID trên một máy. |
| ONLINE nhưng Client không gọi được | Thử business endpoint từ máy Client; kiểm tra IP, firewall, HTTP method và business auth. |
| Registry tạm mất kết nối | Kiểm tra Internet/HTTPS; giữ Companion chạy để tự retry. Sau thời gian TTL Agent có thể offline. |

## 13. Checklist trước khi gửi thông tin cho nhóm khác

- [ ] Agent HTTP hoạt động, có health URL phản ánh trạng thái sẵn sàng.
- [ ] Agent Card đăng ký đúng ID, capability, business endpoint và version.
- [ ] JSON và credential lưu ngoài Git, không chia sẻ bí mật.
- [ ] Companion báo registration ONLINE và heartbeat được cập nhật.
- [ ] Đã kiểm tra tình huống Agent dừng rồi khởi động lại.
- [ ] Client discovery được capability; nếu cần gọi nghiệp vụ liên máy, endpoint phải reachable từ máy Client.

## 14. Tài liệu tham khảo

- [Registry Dashboard](https://103-180-134-53.sslip.io/)
- [Companion Kit v1.0](https://github.com/HPHind110/agent-registry/releases/tag/companion-v1.0.0)
- [Companion Onboarding](https://github.com/HPHind110/agent-registry/blob/main/docs/companion_onboarding.md)
- [Registry API Contract](https://github.com/HPHind110/agent-registry/blob/main/docs/api_contract.md)
- [Agent Integration](https://github.com/HPHind110/agent-registry/blob/main/docs/agent_integration.md)
- [Invocation Contract](https://github.com/HPHind110/agent-registry/blob/main/docs/invocation_contract.md)

> **An toàn:** Không đưa Join Token, ownership credential hoặc Authorization header vào ảnh chụp, issue công khai, source code hay log được chia sẻ.
