# Yılbaşı Tombalası 2027

Arkadaş grubuyla yılbaşında oynamak için tombala sitesi. Sayılar büyük ekranda gösterilir, sesli olarak okunur; oyuncular telefondan kart seçer, çıkan sayıları kartlarında kendileri işaretler (istenirse otomatik işaretlenir). Her oyuncunun bir bakiyesi vardır. Çinko ve tombalada kazananın adı ve ödülü ekrana gelir.

## İki yol var

1. **İnternette yayınla (önerilen):** Sunucu internette çalışır. Büyük ekranı TV, laptop ya da tabletin tarayıcısında adresle açarsın, oyuncular QR okutup girer. Aynı Wi-Fi gerekmez, bilgisayarında bir şey çalıştırman gerekmez. Adımlar: **`INTERNETTE-YAYINLA.md`**
2. **Kendi bilgisayarında çalıştır:** Aşağıdaki "Kurulum" bölümü. Bilgisayar ve telefonlar aynı Wi-Fi'de olmalı.

Aşağıdaki oyun akışı, büyük ekran, sesli anons ve sürprizler iki yolda da aynıdır.

## Kurulum: kendi bilgisayarında (bir kez, 2 dakika)

1. Bir bilgisayarda (Windows, Mac veya Linux) [Node.js](https://nodejs.org) kur. LTS sürümü yeterli. Başka hiçbir şey kurman gerekmez.
2. Bu klasörü bilgisayara çıkar.
3. Başlat:
   - **Windows:** `baslat.bat` dosyasına çift tıkla.
   - **Mac:** `baslat.command` dosyasına çift tıkla. İlk seferde açılmazsa dosyaya sağ tık, Aç.
   - **Terminalden:** `node server.js`

Pencerede üç adres ve bir PIN görünür:

```
Oyuncular : http://192.168.1.20:3000/
Büyük ekran: http://192.168.1.20:3000/tv
Sunucu    : http://192.168.1.20:3000/host
PIN       : 1234
```

Bilgisayar ve telefonlar **aynı Wi-Fi'de** olmalı. İnternet gerekmez.

## Oyun akışı

1. Bilgisayarda `/host` sayfasını aç. Aynı bilgisayardan açınca PIN kendiliğinden girilir. Başka cihazdan açarsan pencerede yazan PIN'i gir.
2. Kart ücretini seç (Ücretsiz, 50, 100, 200, 500 TL veya özel). Ödül dağılımını seç (Klasik 20/30/50, Tombalaya yüklen 10/20/70, Eşit 33/33/34). Havuz ve ödüller anında hesaplanır. Dilersen "Ek hediye yazıları" kısmına çikolata kutusu gibi hediyeler yaz, ödülle birlikte ekranda görünür.
3. Oyunculara QR kodu göster. Telefonla okutup adını ve **giriş bakiyesini** yazıp katılırlar, kartlarını seçerler (en fazla kart sayısını sen belirlersin).
4. Büyük ekranı aç (aşağıya bak).
5. **Sayıları kim çekecek?** kutusundan seç: **sen** (panelde SAYI ÇEK, klavyede Boşluk), **belirlediğin bir oyuncu** (telefonunda büyük bir SAYI ÇEK düğmesi çıkar, sayıyı çeken kişinin adı büyük ekranda yazar) ya da **otomatik** (sayıları kendisi çeker, hızı seçersin). Oyun sürerken de değiştirebilirsin. Sonra **Oyunu başlat**'a bas.
6. Çinko ve tombalada sistem kazananı kendisi bulur ve ekranda gösterir. Aynı çekilişte birden çok kazanan olursa ödül eşit bölünür.

## Büyük ekran: HDMI kablon yoksa

`/tv` sayfası uzaktan okunacak şekilde tasarlandı. Şunlardan biri işini görür:

- **Akıllı TV'nin tarayıcısı:** TV'de tarayıcıyı aç, `/tv` adresini yaz.
- **Yansıtma:** Telefon veya bilgisayardan Chromecast, AirPlay veya Miracast ile `/tv` sekmesini TV'ye yansıt.
- **Tablet veya laptop:** Odanın ortasına koy, ekranın sağ üstündeki **Sade mod** düğmesine bas. Ekranda sadece dev bir top görünür. Dikey tutulan ekranlarda sade mod kendiliğinden açılır.
- **Hiçbiri olmazsa:** Oyuncuların telefonunda da sayı büyük görünür. Panele dokununca tam ekran dev sayı açılır.

Büyük ekranda klavye kısayolları: `S` sesi aç/kapat, `M` sade mod, `F` tam ekran.

## Sesli anons

Çıkan sayı ve kazananlar sesli okunur. Sayı sadece bir kez, kelimeyle söylenir ("otuz yedi"). Ses tarayıcı kuralları gereği bir tıklamayla açılmalı: büyük ekranda **Sesi aç**, host panelinde **Sesli anons** düğmesine bas.

- **Sesi sadece tek cihazda aç.** Birden fazla cihazda açılırsa yankı olur.
- **Sesi değiştirmek için** büyük ekranda **Ses ayarı**'na, host panelinde ve oyuncu sayfasının altında **Ses ayarı**'na bas: listeden bir ses seç, **Dene** ile dinle, hızı ayarla. "Natural", "Premium", "Gelişmiş" ya da "Google" yazan sesler genelde daha doğal okur. Seçim sadece o cihazda geçerlidir. Mac'te daha iyi ses için Sistem Ayarları, Erişilebilirlik, Sesli İçerik, Sistem Sesi, Sesleri Yönet'ten Türkçe bir ses (ör. Yelda, Premium/Gelişmiş) indir.
- Cihazda Türkçe ses yüklü olmalı. Yoksa tarayıcı başka bir sesle okur. Android'de Ayarlar, Metin okuma bölümünden, iPhone'da Ayarlar, Erişilebilirlik, Sesli İçerik bölümünden Türkçe ses indirilebilir.
- Oyuncular kendi telefonlarında da sesi açabilir. Bunu yapan herkes anonsu ayrı ayrı duyar.

## Sürprizler

- **Sürpriz Kutusu:** Oyun sırasında 3 kez kendiliğinden açılır. Rastgele bir oyuncuya ya da herkese küçük bir görev verir (host panelinden elle de açılır).
- **Gece yarısı:** 1 Ocak 2027 saat 00:00'da (Türkiye saati) havai fişek ve "MUTLU YILLAR" ekranı gelir. Otomatik çekiliş bu sırada durur.
- **2027'ye geri sayım** ekranda görünür.
- **Yaklaşanlar:** Çinkoya veya tombalaya 1-2 sayı kalan oyuncuların adı ekranda belirir.

## Sorun giderme

- **Telefon siteye girmiyor:** Aynı Wi-Fi'de mi? Misafir ağlarında cihazlar birbirini göremez. Telefonla aynı ağa bağlan ya da bilgisayarın telefon hotspot'una bağlan. Windows'ta güvenlik duvarı sorarsa "Özel ağlara izin ver" de.
- **Yanlış adres çıkıyor (QR kod boş sayfa açıyor):** Birden çok ağ kartı olabilir. `PUBLIC_URL` değişkeniyle doğru adresi ver (aşağıya bak).
- **Sayfa donarsa:** Yenile. Oyun durumu sunucuda tutulur, oyuncular kaldığı yerden devam eder.
- **Sunucu kapanırsa:** Tekrar başlat. Oyun durumu `tombala-durum.json` dosyasında saklanır, oyuncular ve çıkan sayılar geri gelir.

## Ayarlar (isteğe bağlı)

Ortam değişkenleriyle değişir. Örnek: `PORT=8080 PIN=2027 node server.js` (Windows PowerShell'de: `$env:PORT=8080; $env:PIN=2027; node server.js`).

| Değişken | Anlamı | Varsayılan |
| --- | --- | --- |
| `PORT` | Sunucu portu | 3000 (Render'da 10000) |
| `PIN` | Host PIN'i | rastgele (internette 6 hane) |
| `PUBLIC_URL` | QR kodda ve adreslerde görünecek adres | otomatik |
| `HOSTED` | İnternette çalışma modu: host PIN'i hiçbir zaman otomatik verilmez | Render'da otomatik |
| `KEEPALIVE_URL` | Sunucunun oyun sırasında kendine istek atıp uyanık kalacağı adres | Render'da otomatik |
| `NEWYEAR_AT` | Gece yarısı kutlaması zamanı (ISO tarih, test için) | 2027-01-01 00:00 TR |
| `STATE_FILE` | Oyun durumu dosyası | `tombala-durum.json` |

## Para konusu

Site gerçek para toplamaz ve ödeme almaz. Masadaki parayı sen yönetirsin, site sadece bakiyeleri hesaplar.

- Her oyuncu katılırken **giriş bakiyesini** kendisi yazar (boş bırakırsa 0).
- Telefonunun üstündeki çubukta **güncel bakiyesini** görür: giriş bakiyesi − kart bedeli + kazançlar. Kart alınca düşer, çinko ya da tombala kazanınca artar.
- Host panelinde **Oyuncular** listesinde herkesin bakiyesi ve **Bakiyeler** bölümünde sıralı özet vardır. **Özeti kopyala** ile oyun sonunda kimin ne kadar bakiyesi olduğunu mesaj olarak gönderebilirsin.
- Yanlış yazılan giriş bakiyesini oyuncunun satırındaki **Bakiye** düğmesiyle düzeltirsin.
- **Yeni tur** deyince herkesin güncel bakiyesi yeni turun giriş bakiyesi olur.
- Başkasının bakiyesini oyuncular görmez, sadece host görür.

## Kurallar

90 toplu Türk tombalası: her kart 3 satır × 9 sütun, satırda 5 sayı, toplam 15 sayı.

- **1. çinko:** Bir satırın tamamı çıkınca.
- **2. çinko:** İki satırın tamamı çıkınca.
- **Tombala:** Üç satır birden tamamlanınca.

Kazananlar sunucuda, çıkan sayılara bakılarak hesaplanır. Telefondaki işaretleme sadece gösterim içindir, işaretlemeyi unutsan da çinko ve tombala sayılır. Varsayılan **elle işaretleme**: çıkan sayı kartında varsa yanıp söner, dokununca işaretlenir. İstersen telefonda **Otomatik işaretle**'yi seçersin (bu seçim her oyuncunun kendi telefonundadır).

## Testler

```
node test/game.test.js   # kart ve kazanan mantığı, kart doğrulama
node test/e2e.js         # gerçek sunucuyla uçtan uca oyun
node test/hosted.js      # internet modu: adres, PIN koruması, yedekten geri yükleme (bakiye ve çeken oyuncu dahil)
```

Lisans notu: `public/qrcode.js` MIT lisanslı `qrcode-generator` kütüphanesidir. Yazı tipi Alfa Slab One, SIL OFL lisanslıdır.
