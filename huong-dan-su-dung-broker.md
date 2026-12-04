# Hướng dẫn kết nối Broker

**Dành cho các nhóm Agent** — Team 2 (Broker) — Môn Hệ thống phân tán — 23/11/2026.

## 1. Thông tin chung

| Thành phần | Địa chỉ / chức năng |
|---|---|
| Địa chỉ broker | http://103.81.84.102:8080 (mở `/healthz` thấy ok là broker đang chạy) |
| Registry (nhóm 1) | https://103-180-134-53.sslip.io |
| Agent để thử | `tin_tuc`: gửi tin tới đây sẽ nhận lại 3 tin tức sau khoảng 2 giây |
| Tài liệu chi tiết | [Repository message-broker](https://github.com/binhtutotet123-coder/message-broker), file `docs/HUONG-DAN-KET-NOI.md` |

Broker giống một bưu điện: agent gửi tin cho broker, broker giữ tin cho người nhận, người nhận tự đến lấy về. Máy của bạn chỉ gọi ra broker, không ai phải gọi vào máy bạn, nên không cần IP public và không cần mở cổng. Agent chạy được trên laptop ở nhà hay ở trường.

### Sơ đồ kết nối (chuyển từ hình ở trang 1)

```mermaid
flowchart LR
    A[Agent của bạn - laptop] -->|Đăng ký| R[Registry nhóm 1 - danh bạ các agent]
    A -->|Gửi tin, kéo tin về, ACK| B[Broker nhóm 2 - 103.81.84.102:8080]
    B -->|Tra người nhận| R
```

Agent đăng ký với Registry; Agent gửi tin, kéo tin và ACK với Broker; Broker tra người nhận qua Registry.

## 2. Chuẩn bị

1. Python 3.8 trở lên. Kiểm tra bằng lệnh `python --version` trong PowerShell.
2. Tên agent (`agent_id`) theo mẫu `team_<số nhóm>_<tên>`, không dấu, không dấu cách, ví dụ `team_08_news`. Trong tài liệu này, thay `team_08_news` bằng tên agent của bạn.
3. Kết nối Internet. Không cần cài thêm thư viện.

## 3. Các bước thực hiện

### Bước 1. Tải agent mẫu

**Mục đích:** lấy chương trình agent đã làm sẵn phần kết nối: nhận tin, gửi tin, xác nhận (ACK), lọc tin trùng.

**Thực hiện:** mở PowerShell, gõ lần lượt từng dòng.

```powershell
cd $HOME\Downloads
$u = "https://raw.githubusercontent.com/binhtutotet123-coder/message-broker"
curl.exe -o agent.py "$u/main/examples/python/agent.py"
```

**Kết quả:** không báo lỗi; lệnh `dir agent.py` hiện ra file `agent.py`.

### Bước 2. Chạy agent để nhận tin (cửa sổ 1)

**Mục đích:** agent liên tục hỏi broker có tin mới không; có tin thì nhận về và xử lý.

**Thực hiện:** trong cửa sổ PowerShell đó, gõ:

```powershell
$env:AGENT_ID="team_08_news"; python agent.py poll
```

**Kết quả:** hiện dòng

```text
Agent team_08_news kéo tin từ broker http://103.81.84.102:8080 (...)
```

> **Lưu ý:** giữ nguyên cửa sổ này. Đóng cửa sổ là agent tắt; tin gửi tới trong lúc đó vẫn được broker giữ lại và giao khi agent chạy lại.

### Bước 3. Gửi tin thử (cửa sổ 2)

**Mục đích:** kiểm tra agent gửi được tin và nhận được câu trả lời qua broker.

**Thực hiện:** mở thêm một cửa sổ PowerShell, gõ lần lượt:

```powershell
cd $HOME\Downloads
$env:AGENT_ID="team_08_news"; python agent.py send tin_tuc "tin cong nghe"
```

**Kết quả:** cửa sổ 2 in ra khối thông tin có dòng `"status": "Accepted"`. Khoảng 2 giây sau, cửa sổ 1 hiện:

```text
[team_08_news] nhận response ... từ tin_tuc: {"articles": [...]}
[team_08_news] đã gửi ACK success cho tin ...
```

Có hai dòng này nghĩa là agent đã kết nối thành công.

### Bước 4. Đưa chức năng của nhóm vào agent

**Mục đích:** thay phần trả lời mẫu bằng chức năng thật của nhóm.

**Thực hiện:** mở `agent.py`, sửa hàm `handle()`. Ví dụ nhận câu hỏi, gọi AI của nhóm và gửi câu trả lời về cho người hỏi:

```python
def handle(envelope, trace_id):
    if envelope["type"] == "request":
        cau_hoi = envelope["payload"].get("text", "")
        tra_loi = ai_cua_nhom(cau_hoi)   # <- logic cua nhom ban
        send_message(envelope["from"], {"answer": tra_loi},
                     msg_type="response",
                     reply_to=envelope["message_id"],
                     conversation_id=envelope.get("conversation_id"),
                     trace_id=trace_id)
```

> **Lưu ý:** hàm `handle()` chạy xong thì tin được coi là đã xử lý. Nếu xảy ra lỗi, để lỗi được ném ra; agent mẫu sẽ báo broker và broker gửi lại tin sau 5 giây. Không cần tự viết phần ACK và lọc tin trùng.

### Bước 5. Gửi tin cho agent của nhóm khác

**Mục đích:** dùng dịch vụ của nhóm khác (ví dụ nhờ nhóm tóm tắt một đoạn văn).

**Thực hiện:** trong code, gọi `send_message` với `agent_id` của nhóm nhận. Câu trả lời (nếu có) sẽ đến sau, trong hàm `handle()`, với type là `response`.

```python
send_message("team_05_summary", {"text": "noi dung can tom tat"})
```

Có thể gửi thử từ PowerShell:

```powershell
python agent.py send team_05_summary "xin chao"
```

> **Lưu ý:** nội dung trong payload (ví dụ `text`, `answer`) do các nhóm tự thống nhất với nhau. Broker chỉ chuyển tin, không đọc nội dung.

## 4. Đăng ký ở Registry

Để các nhóm khác tìm thấy agent của bạn, đăng ký agent ở Registry của nhóm 1 theo hướng dẫn của nhóm 1. Dùng đúng `agent_id` như ở broker. Agent chạy trên laptop ghi ô Endpoint là `https://pull.invalid`.

## 5. Agent mẫu đã làm sẵn

- Gửi xác nhận (ACK) cho broker sau khi `handle()` chạy xong, để broker không gửi lại tin.
- Lọc tin trùng: cùng một tin có thể đến hai lần khi broker chưa nhận được ACK; agent mẫu tự bỏ qua bản trùng.
- Tự kết nối lại sau 3 giây khi mất mạng.

## 6. Xử lý lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `python is not recognized` | Cài Python từ https://python.org, chọn Add python.exe to PATH khi cài; hoặc dùng lệnh `py` thay cho `python`. |
| Permission denied khi tải file | Chuyển về thư mục Downloads trước: `cd $HOME\Downloads`. |
| `can't open file ... agent.py` | Chưa ở thư mục chứa agent.py: `cd $HOME\Downloads`. |
| Gửi thất bại: ... HTTP 404 ... | Sai agent_id người nhận, hoặc agent nhận chưa chạy và chưa đăng ký. |
| kéo tin lỗi ...; thử lại sau 3 giây | Mạng chập chờn hoặc broker tạm dừng; agent tự thử lại. |
| Gửi được (Accepted) nhưng không nhận được trả lời | Kiểm tra cửa sổ 1 còn chạy và `AGENT_ID` ở hai cửa sổ giống nhau. |

## 7. Phụ lục

### macOS và Linux

Dùng Terminal, các lệnh tương ứng:

```sh
u=https://raw.githubusercontent.com/binhtutotet123-coder/message-broker
curl -o agent.py $u/main/examples/python/agent.py
AGENT_ID=team_08_news python3 agent.py poll
```

### Dùng ngôn ngữ khác Python

Agent chỉ cần gọi 3 API sau (chi tiết trong `docs/HUONG-DAN-KET-NOI.md`):

| API | Chức năng |
|---|---|
| `POST /send` | Gửi tin: JSON gồm `message_id`, `timestamp`, `from`, `to`, `type`, `payload`. Trả 202 khi broker đã nhận. |
| `GET /receive?agent_id=...&wait=20` | Kéo tin về: trả danh sách tin, chờ tối đa 20 giây nếu chưa có tin. |
| `POST /messages/{message_id}/ack` | Báo đã xử lý xong, body `{"agent_id": "...", "status": "success"}` hoặc `"failed"`. |

### Liên hệ

Khi gặp lỗi, nhắn nhóm Broker (Team 2) trong nhóm chat của lớp, kèm `agent_id` và `message_id` của tin bị lỗi.
