# Print Studio FC — Blogger + GitHub Pages

Aplikasi statis untuk usaha fotokopi kecil dengan dua modul terpisah:

1. **Cetak Pasfoto**
   - Banyak foto dalam satu pekerjaan.
   - Preset 2×3, 3×4, 4×6, 35×45 mm, dan ukuran khusus.
   - Zoom, geser, rotasi, jumlah salinan, susun otomatis, dan garis potong.
   - Hapus/ganti background sederhana secara lokal di browser.

2. **Cetak KTP**
   - Foto/unggah sisi depan dan belakang.
   - Koreksi perspektif empat titik memakai OpenCV.js.
   - Mode satu sisi atau dua sisi manual.
   - Halaman belakang mencerminkan posisi kiri-kanan atau atas-bawah, bukan membalik tulisan.
   - Rotasi belakang 180° dan koreksi posisi X/Y dalam milimeter.

## Privasi

Foto dan KTP diproses di browser. Aplikasi ini tidak memiliki server unggah dan tidak menyimpan gambar pelanggan ke GitHub/Blogger. Koreksi posisi halaman belakang disimpan di `localStorage` perangkat.

## Struktur berkas

```text
print-studio-blogger/
├── index.html
├── styles.css
├── app.js
├── blogger-theme.xml
├── .nojekyll
└── README.md
```

## A. Pasang di GitHub Pages

1. Masuk ke GitHub dan buat repository baru bernama `print-studio-blogger`.
2. Pilih **Public** agar GitHub Pages dapat digunakan dengan mudah.
3. Klik **Add file → Upload files**.
4. Unggah `index.html`, `styles.css`, `app.js`, `.nojekyll`, dan `README.md` ke root repository.
5. Buka **Settings → Pages**.
6. Pada **Source**, pilih **Deploy from a branch**.
7. Pilih branch **main**, folder **/(root)**, lalu klik **Save**.
8. Tunggu sampai alamat berikut aktif:

```text
https://NAMA-PENGGUNA.github.io/print-studio-blogger/
```

## B. Hubungkan ke Blogger

1. Buka `blogger-theme.xml` dengan Notepad atau VS Code.
2. Cari teks:

```text
https://USERNAME.github.io/print-studio-blogger/
```

3. Ganti `USERNAME` dengan nama pengguna GitHub Anda.
4. Di Blogger buka **Tema**.
5. Cadangkan tema lama terlebih dahulu.
6. Pilih **Pulihkan/Restore → Upload**, lalu unggah `blogger-theme.xml` yang sudah diedit.
7. Buka alamat blog. Aplikasi GitHub Pages akan tampil layar penuh di Blogger.

## C. Pengaturan cetak Epson L3250

Pada dialog cetak Chrome:

- Printer: Epson L3250 Series.
- Ukuran kertas: sama dengan pilihan di aplikasi.
- Skala: **100%**.
- Margin: **Tidak ada/None**.
- Header dan footer: **Nonaktif**.
- Gunakan dialog sistem bila perlu memilih jenis kertas, kualitas foto, atau mode warna Epson.

## D. Uji cetak dua sisi KTP

1. Gunakan kertas biasa untuk pengujian.
2. Pilih 2 sisi manual dan jumlah 1.
3. Cetak sisi depan.
4. Ikuti petunjuk pembalikan kertas.
5. Cetak sisi belakang.
6. Jika sisi belakang bergeser, ukur pergeserannya dan isi koreksi horizontal/vertikal.
7. Nilai koreksi akan tersimpan di perangkat tersebut.

## Catatan versi awal

- Hapus background menggunakan deteksi warna latar yang terhubung ke tepi gambar. Fitur ini cocok untuk latar polos, tetapi belum setara model AI profesional.
- OpenCV.js dimuat dari dokumentasi OpenCV ketika koreksi perspektif KTP pertama kali digunakan.
- Browser tetap menampilkan dialog cetak; halaman web tidak dapat mencetak diam-diam ke printer.
