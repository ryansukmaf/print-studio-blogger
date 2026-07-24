# Print Studio FC v6

Versi ini memperbaiki keluaran tanda potong dan merombak editor foto agar lebih nyaman digunakan melalui HP.

## Perubahan utama

### 1. Tanda potong pada cetak/PDF

- Tanda potong sekarang menggunakan garis berbasis `border`, bukan warna latar CSS.
- Garis tetap muncul walaupun opsi **Background graphics** pada dialog cetak tidak diaktifkan.
- Perbaikan berlaku pada menu Pasfoto dan KTP.
- Gaya garis juga ditanamkan langsung pada salinan lembar yang dikirim ke dialog cetak.

### 2. Thumbnail pasfoto aktif

Thumbnail di samping nama berkas sekarang langsung memperlihatkan:

- orientasi potret/lanskap;
- zoom;
- rotasi;
- pergeseran X dan Y;
- brightness;
- kontras;
- mode hitam putih.

Tombol **Atur Foto**, orientasi, salin, dan hapus ditempatkan pada bagian atas kartu agar mudah dijangkau di HP.

### 3. Editor foto baru

Tombol **Atur Foto** membuka jendela editor seperti referensi video, dengan:

- pratinjau besar;
- tombol rotasi kiri/kanan 90°;
- input angka rotasi;
- slider dan input angka Zoom;
- slider dan input angka Geser X;
- slider dan input angka Geser Y;
- slider dan input angka Brightness;
- slider dan input angka Kontras;
- Reset, Batal, dan Terapkan.

Perubahan terlihat langsung pada pratinjau editor dan layout kertas.

## Cara memperbarui GitHub Pages

Timpa berkas berikut pada repository:

- `index.html`
- `styles.css`
- `app.js`
- `README.md`

Commit dengan pesan, misalnya:

`Update Print Studio FC v6`
