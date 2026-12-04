# GorClass AI / PTN Smart Board

**Smart Classroom Command Center (MVP Phase 1)** — ระบบนิเวศการสอนอัจฉริยะแบบ **3-Screen Ecosystem** (Teacher Controller + Stage Display + Student Mobile) ออกแบบตามมาตรฐาน PDPA, Role Isolation และ Offline-First Resilience

**Dev By Kru.gorthailand**

---

## 3 หน้าจอหลัก (Routes)
- **`/controller`** — หน้าจอแท็บเล็ต / iPad ครู (สร้าง PIN 4 หลัก, Blackout, Lock คำตอบ, Reveal เฉลย, Undo, Multi-phase Timer, สุ่มชื่อไม่ซ้ำ, โพยสอน & Traffic Light ส่วนตัว, เช็กชื่ออัตโนมัติ + Export CSV ปถ.05)
- **`/stage`** — หน้าจอทีวี / โปรเจกเตอร์หน้าห้องแบบ **Read-Only** (แสดง QR/PIN, นาฬิกาจับเวลา, สุ่มชื่อ, ตัววัดระดับเสียง Web Audio API และโหมดสำรองออฟไลน์)
- **`/join`** — หน้าจอมือถือนักเรียนแบบ **ไม่ต้องล็อกอิน** (กรอก PIN + เลขที่ + ชื่อเล่น เช็กชื่ออัตโนมัติ และส่งสัญญาณไฟความเข้าใจ Traffic Light)

---

## การ Deploy ขึ้น Vercel + Supabase (ฟรี ไม่ต้องผูกบัตรเครดิต)

### 1. ตั้งค่า Supabase (ฟรี)
1. สร้างโปรเจกต์ใหม่ที่ [Supabase](https://supabase.com/)
2. เปิด **SQL Editor** แล้วรันสคริปต์ทั้งหมดจากไฟล์ `supabase/schema.sql`
3. ไปที่ **Authentication → Providers → Anonymous Sign-Ins** แล้วกดเปิดใช้งาน (**Enable**)
4. คัดลอกค่า **Project URL** และ **anon public key** จาก **Project Settings → API**

### 2. นำเข้า (Import) โปรเจกต์ขึ้น Vercel
1. Import Repository นี้ใน [Vercel](https://vercel.com/) (Framework Preset: `Vite`)
2. เพิ่ม **Environment Variables** ใน Vercel Project Settings:
   - `VITE_SYNC_MODE` = `supabase`
   - `VITE_SUPABASE_URL` = *(Project URL จาก Supabase)*
   - `VITE_SUPABASE_ANON_KEY` = *(anon key จาก Supabase)*
3. กด **Deploy** (ไฟล์ `vercel.json` รองรับ SPA Routing ทุกหน้า `/controller`, `/stage`, `/join` เรียบร้อยแล้ว)

---

## โหมดเสริม: LAN Classroom Server (ใช้ในวง Wi-Fi ห้องเรียนโดยไม่ต่อเน็ต)

```bash
npm install
npm run lan:start
```

เซิร์ฟเวอร์จะแสดงลิงก์ IP ในวง Wi-Fi (`http://<LAN-IP>:4173/controller?sync=lan`) เพื่อเปิดใช้งานร่วมกันได้ทันที

---

## การทดสอบและพัฒนา
```bash
npm run dev       # รันเซิร์ฟเวอร์พัฒนา (Local Browser Sync)
npm test          # รัน Unit & Integration Tests (Vitest)
npm run typecheck # ตรวจสอบ TypeScript
npm run build     # สร้างไฟล์ Production ใน dist/
```
