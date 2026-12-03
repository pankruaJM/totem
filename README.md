# Totem Kingdom – ฟอร์มบันทึกผู้เข้าใช้บริการ

ฟอร์มสำหรับพนักงานหน้าร้าน ข้อมูลถูกบันทึกลง Google Sheet ทันทีเมื่อกด "บันทึกข้อมูล"
และสรุปส่งอีเมลทุกวันเวลา 20:00 น. (ไฟล์ CSV แนบ เปิดด้วย Excel ได้)

```
index.html (ฟอร์ม)  ──POST──►  Google Apps Script (Code.gs)  ──►  Google Sheet "Records"
                                         │
                       ตั้งเวลาทุกวัน 20:00 ─┴─►  อีเมลสรุป + CSV ถึง pankrua.wi@jaymartinsurance.co.th
```

## ไฟล์
| ไฟล์ | หน้าที่ |
|---|---|
| `index.html` | หน้าฟอร์ม (ตั๋วผู้ใหญ่/เด็ก, เตือนเมื่อเน็ตหลุด, กันปิดหน้าเว็บโดยไม่ตั้งใจ) |
| `assets/jaymart-logo.png` | โลโก้ Jaymart Insurance (มาจาก JMI platform) |
| `assets/totem-logo.svg` | **โลโก้ชั่วคราว** — เปลี่ยนเป็นไฟล์โลโก้จริงของ Totem Kingdom |
| `apps-script/Code.gs` | รับข้อมูล, บันทึกลง Sheet, ส่งอีเมลรายวัน |
| `apps-script/appsscript.json` | ตั้งค่า timezone Asia/Bangkok และสิทธิ์ที่ใช้ |

## ติดตั้ง (ประมาณ 10 นาที) — ใช้บัญชี Google ของบริษัท ห้ามใช้บัญชีส่วนตัว
1. สร้าง Google Sheet ใหม่ ตั้งชื่อเช่น `Totem Kingdom – ผู้เข้าใช้บริการ`
2. เมนู **Extensions → Apps Script**
3. วางเนื้อหา `apps-script/Code.gs` ทับไฟล์ `Code.gs`
4. ⚙️ Project Settings → ติ๊ก *Show "appsscript.json"* แล้ววางเนื้อหา `apps-script/appsscript.json`
5. เลือกฟังก์ชัน `setupDailyTrigger` → **Run** → อนุญาตสิทธิ์ (ทำครั้งเดียว — จะสร้างชีต `Records` และตั้งเวลา 20:00)
6. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - กด Deploy แล้วคัดลอก URL ที่ลงท้ายด้วย `/exec`
7. เปิด `index.html` แก้บรรทัด `const SCRIPT_URL = "";` ใส่ URL จากข้อ 6
8. นำ `index.html` + โฟลเดอร์ `assets/` ขึ้นเว็บ (เช่น ระบบ upload partner page ของ JMI back office)
9. ทดสอบ: กรอกฟอร์ม 1 รายการ → ดูว่ามีแถวใหม่ใน Sheet → ใน Apps Script กด Run `sendDailyReport` เพื่อลองส่งอีเมลทันที

> แก้ Code.gs ภายหลัง ต้อง **Deploy → Manage deployments → Edit → New version** ไม่งั้น URL เดิมยังใช้โค้ดเก่า

## พฤติกรรมที่ควรรู้
- **เตือนเน็ตหลุด**: มีแถบสีส้มด้านบนทันทีที่ออฟไลน์ ปุ่มบันทึกจะแจ้งว่า "ยังไม่ถูกบันทึก" ข้อมูลที่กรอกยังอยู่บนหน้าจอ และเบราว์เซอร์จะถามก่อนปิดหน้า ถ้ายังไม่ได้บันทึก
- **กดซ้ำไม่บันทึกซ้ำ**: ถ้าเน็ตช้าแล้วพนักงานกดอีกครั้ง server จะจำรายการเดิมได้
- **เวลาส่งอีเมล**: Google ส่งในช่วงประมาณ 20:00 น. (อาจคลาดได้ราว ±15 นาที) สรุปรายการที่*บันทึก*ในวันนั้น
- **โควตา**: บัญชี Google Workspace ส่งได้ ~1,500 อีเมล/วัน (ใช้วันละ 1 ฉบับ)
- **เพิ่มผู้รับ**: แก้ `RECIPIENTS` ใน Code.gs คั่นด้วย `,`

## PDPA
- ข้อมูลอยู่ใน Google Sheet ของบัญชีบริษัท — แชร์ Sheet เฉพาะคนที่จำเป็น
- ฟอร์มบังคับติ๊ก "ยินยอม" ก่อนบันทึก (ควรให้ฝ่ายกฎหมายตรวจข้อความ)
- อีเมลมีข้อมูลส่วนบุคคล ห้ามส่งต่อ; กำหนดระยะเวลาเก็บข้อมูลและลบแถวเก่าตามนโยบาย

## ทดสอบหน้าเว็บในเครื่อง
`node .claude/serve.js` แล้วเปิด http://127.0.0.1:5178
