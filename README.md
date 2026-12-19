# Sistem Manajemen Konten Pemasaran — UC-01 Microservices

Proyek ini mengimplementasikan UC-01 **Membuat Tugas Konten** dengan React/Next.js sebagai Web UI dan API Gateway, serta tiga Node.js microservices. Gunakan Node.js 22.13 atau lebih baru (`node:sqlite`).

## Arsitektur

```mermaid
flowchart LR
  Browser[React UI / Postman] --> Gateway[Next.js API Gateway :3000]
  Gateway --> Process[Content Task Process Service :4103]
  Gateway --> Campaign[Campaign Service :4101]
  Gateway --> Tasks[Content Task Service :4102]
  Process --> Campaign
  Process --> Tasks
  Campaign --> CampaignDB[(campaign-service.sqlite)]
  Tasks --> TaskDB[(content-task-service.sqlite)]
```

- **Web/API Gateway:** menerima request dari UI dan Postman serta mempertahankan public API UC-01 yang sudah ada.
- **Content Task Process Service:** mengorkestrasi pembuatan tugas, memvalidasi input, memeriksa kampanye melalui Campaign Service, lalu memanggil Content Task Service.
- **Campaign Service:** memiliki tabel dan database kampanye sendiri; menyediakan daftar kampanye dan lookup internal berdasarkan ID.
- **Content Task Service:** memiliki database tugas sendiri; menyediakan operasi daftar, detail, pembuatan internal, serta import tugas lama.
- **Database-per-service:** Campaign Service dan Content Task Service tidak berbagi file database. Nama kampanye disimpan sebagai snapshot pada tugas sehingga Content Task Service tidak membaca database milik Campaign Service.

Layanan berjalan sebagai proses/container Node.js terpisah, berkomunikasi melalui REST/HTTP dan JSON. Ini bukan lagi satu proses Next.js yang mengakses satu database untuk seluruh domain.

## Menjalankan seluruh stack secara lokal

```bash
npm install
npm run dev
```

`npm run dev` akan mengompilasi TypeScript services, menyalin data dari database monolith lama bila tersedia, menyalakan ketiga services, menunggu health check, lalu menjalankan Next.js. Buka http://localhost:3000. Tekan `Ctrl+C` untuk menghentikan seluruh proses.

Port lokal:

| Komponen | Port |
|---|---:|
| Web UI + API Gateway | `3000` |
| Campaign Service | `4101` |
| Content Task Service | `4102` |
| Content Task Process Service | `4103` |

Untuk menjalankan UI saja (tanpa backend services), gunakan `npm run dev:web`; request API akan gagal jika services tidak sedang berjalan.

## Menjalankan sebagai container terpisah

Docker Compose menjalankan Web/API Gateway, tiap microservice, dan proses migrasi database lama. Setiap service memakai named volume terpisah untuk SQLite.

```bash
docker compose up --build
```

Buka http://localhost:3000. Hentikan dengan `Ctrl+C`; gunakan `docker compose down` untuk menghentikan dan `docker compose down -v` hanya jika memang ingin menghapus database volumes.

## REST API publik

UI dan Postman tetap mengakses API Gateway pada `http://localhost:3000`:

- `GET /api/v1/campaigns`
- `POST /api/v1/content-task-processes`
- `GET /api/v1/tasks` (query opsional `campaignId`, `q`)
- `GET /api/v1/tasks/{taskId}`
- `POST /api/v1/tasks/migrate` (endpoint internal untuk migrasi browser lama)

Internal endpoints antar-service tidak diekspos sebagai port publik di Docker Compose. Pada local development, service listen di port masing-masing agar mudah diinspeksi.

## Data dan migrasi

- Database lama `data/uc01.sqlite` tidak dihapus atau diubah oleh proses migrasi.
- `npm run migrate:services` menyalin kampanye dan tugas lama secara idempotent ke `data/campaign-service.sqlite` dan `data/content-task-service.sqlite`.
- Tugas yang sebelumnya masih berada dalam `localStorage` dipindahkan oleh UI melalui endpoint migrasi saat halaman dibuka.
- Path database dapat diatur melalui `CAMPAIGN_DB_PATH` dan `CONTENT_TASK_DB_PATH`; secara default file dibuat di folder `data/`.
- File SQLite dan file WAL diabaikan oleh Git.

## Pengembangan

- `npm run build:services` — compile tiga layanan TypeScript ke `dist/services/`.
- `npm run build:web` — build Next.js saja.
- `npm run build` — compile services dan build Next.js.
- `npm run lint` — lint UI, gateway, dan source services.
- Postman collection dan environment lokal tetap tersedia di folder `postman/`.

Autentikasi dan modul di luar UC-01 belum termasuk dalam cakupan aplikasi ini.
