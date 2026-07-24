# Print Studio FC v8

Versi ini menyederhanakan menu Pasfoto dan meningkatkan alur pemasukan gambar KTP.

## Perubahan utama

### 1. Penghapus background dihapus

Fitur hapus/ganti background beserta seluruh modal, kontrol, dan kode pemrosesannya sudah dihapus dari menu Pasfoto. Editor Pasfoto tetap menyediakan:

- zoom;
- rotasi;
- geser X/Y;
- brightness;
- kontras;
- portrait/landscape;
- frame;
- mode berwarna/hitam putih.

### 2. KTP dapat dimasukkan melalui file

Pada sisi depan dan belakang tersedia tombol terpisah:

- **Unggah File** untuk memilih gambar JPG, PNG, atau WebP dari perangkat;
- **Scan Kamera** untuk mengambil gambar langsung dari kamera HP/laptop.

Gambar hasil unggahan maupun scan tetap diproses lokal di perangkat dan dapat dirapikan melalui tombol **Rapikan Depan/Belakang**.

### 3. Panduan ukuran KTP saat scan kamera

Saat kamera dibuka, layar menampilkan kotak panduan dengan rasio ukuran KTP **85,6 × 53,98 mm**. Area di luar kotak dibuat lebih gelap agar KTP mudah disejajarkan.

Ketika tombol **Ambil Gambar** ditekan:

- hanya bagian kamera yang berada di dalam kotak panduan yang diambil;
- hasil otomatis dipotong ke rasio KTP;
- hasil disimpan ke sisi depan atau belakang yang dipilih;
- tersedia tombol **Ganti Kamera** untuk beralih kamera depan/belakang.

Akses kamera memerlukan HTTPS dan izin browser. GitHub Pages sudah menggunakan HTTPS.

## Cara memperbarui GitHub

Timpa berkas berikut pada root repository:

- `index.html`
- `styles.css`
- `app.js`
- `README.md`
- `.nojekyll`

Pesan commit yang disarankan:

```text
Update Print Studio FC v8
```

Setelah GitHub Pages diperbarui, lakukan `Ctrl + F5` atau buka melalui tab samaran pada HP agar cache versi lama tidak digunakan.
