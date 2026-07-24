# Print Studio FC v2 — GitHub Pages

Aplikasi statis untuk usaha fotokopi dengan dua modul terpisah:

1. **Cetak Pasfoto**
   - Banyak foto dalam satu pekerjaan.
   - Preset 2×3, 3×4, 4×6, 35×45 mm, dan ukuran khusus.
   - Kolom lebar dan tinggi hanya muncul saat memilih ukuran **Khusus**.
   - Zoom, geser, rotasi, jumlah salinan, susun otomatis, dan penggantian background sederhana.
   - Tanda potong dapat dipilih: garis bantu sudut, titik sudut, atau tanpa tanda.

2. **Cetak KTP**
   - Foto/unggah sisi depan dan belakang.
   - Koreksi perspektif empat titik dengan pemrosesan Canvas ringan tanpa OpenCV.
   - Mode satu sisi atau dua sisi manual.
   - Halaman belakang mencerminkan posisi kiri-kanan atau atas-bawah, bukan membalik tulisan.
   - Rotasi belakang 180° dan koreksi posisi X/Y dalam milimeter.

## Perbaikan v2

- Pratinjau kini tampil pada HP dan menyesuaikan lebar layar.
- Sistem cetak memakai salinan lembar khusus di `printRoot`, sehingga hasil **Cetak / Simpan PDF** di HP tidak lagi bergantung pada elemen pratinjau yang tersembunyi.
- Tanda potong lama berupa garis tepi penuh diganti dengan garis bantu sudut atau titik sudut.
- Koreksi perspektif KTP tidak lagi memuat OpenCV yang besar. Pemrosesan dilakukan langsung dengan Canvas dan mesh ringan agar lebih cepat di HP maupun laptop.

## Privasi

Foto dan KTP diproses di browser. Aplikasi tidak mempunyai server unggah dan tidak menyimpan gambar pelanggan ke GitHub. Koreksi posisi halaman belakang disimpan di `localStorage` perangkat.

## Berkas yang dipakai

```text
index.html
styles.css
app.js
.nojekyll
README.md
```

## Memperbarui repository GitHub

Repository:

```text
https://github.com/ryansukmaf/print-studio-blogger
```

1. Buka repository tersebut.
2. Buka berkas `index.html`, klik ikon pensil, ganti seluruh isinya dengan versi baru, lalu klik **Commit changes**.
3. Ulangi langkah yang sama untuk `styles.css` dan `app.js`.
4. Cara yang lebih cepat: pilih **Add file → Upload files**, lalu unggah ketiga berkas baru. GitHub akan menawarkan penggantian berkas yang namanya sama.
5. Klik **Commit changes**.
6. Tunggu sekitar 1–3 menit, lalu buka:

```text
https://ryansukmaf.github.io/print-studio-blogger/
```

7. Lakukan hard refresh:
   - Windows: `Ctrl + F5`
   - Android Chrome: hapus cache situs atau buka tab samaran untuk pengujian pertama.

## Pengaturan cetak/PDF

Pada dialog cetak Chrome:

- Tujuan: printer atau **Simpan sebagai PDF**.
- Ukuran kertas: sama dengan pilihan aplikasi.
- Skala: **100%**.
- Margin: **Tidak ada/None**.
- Header dan footer: **Nonaktif**.
- Untuk hasil foto, aktifkan pencetakan grafis latar bila browser menyediakan opsi tersebut.

## Uji cetak dua sisi KTP

1. Gunakan kertas biasa untuk pengujian.
2. Pilih **2 Sisi Manual** dan jumlah 1.
3. Cetak sisi depan.
4. Balik kertas sesuai pilihan sisi panjang atau sisi pendek.
5. Cetak sisi belakang.
6. Jika sisi belakang bergeser, ukur selisihnya dan isi koreksi horizontal/vertikal.
