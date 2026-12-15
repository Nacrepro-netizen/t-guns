# T-GUNS Online — 3D Multiplayer FPS

**Canlı Oyun Sitesi:** https://nacrepro-netizen.github.io/t-guns/

## Özellikler
- **Anında 7/24 Ücretsiz İnternet Multiplayer:** Varsayılan olarak ücretsiz, uykuya geçmeyen ve kayıt gerektirmeyen WSS bulut aktarıcılarını (**HiveMQ Bulut WSS** + otomatik yedek **EMQX Bulut WSS**) kullanır.
- **Oda Kodu ve Davet Linki:** Lobiden (`🌐 MULTIPLAYER LOBİ`) oda kodu seçebilir, takma ad belirleyebilir ve tek tıkla arkadaşlarına davet linki (`https://nacrepro-netizen.github.io/t-guns/?room=oda_adi`) gönderebilirsin.
- **16 Gerçek Oyuncu + Opsiyonel Botlar:** Oda kapasitesi 16 gerçek oyuncudur. Yapay zeka botları en fazla 4 adet ile sınırlıdır ve gerçek oyuncu kontenjanını doldurmaz (lobiden kapatılabilir).
- **Kendi Özel Sunucunu Bağlama Opsiyonu:** İstersen bu depodaki hazır sunucu kodlarını kullanarak kendi özel WebSocket sunucunu ücretsiz kurup lobi üzerinden `?server=wss://...` şeklinde bağlayabilirsin.

## İsteğe Bağlı Kendi Ücretsiz Sunucunu Kurma

### Seçenek A — Render.com (Ücretsiz Plan)
1. Render.com'da **New + → Blueprint** seç ve bu GitHub deposunu bağla (`render.yaml` otomatik algılanır).
2. Oluşan `wss://<uygulaman>.onrender.com` adresini oyundaki **Multiplayer Lobi → Özel WebSocket Sunucusu** alanına yapıştır veya linkle paylaş:
   `https://nacrepro-netizen.github.io/t-guns/?room=arena_1&server=wss://<uygulaman>.onrender.com`
*(Not: Render ücretsiz planında 15 dakika boşta kalınca sunucu uykuya geçer; oyunun varsayılan bulut sunucusu ise 7/24 açıktır.)*

### Seçenek B — Cloudflare Workers + Durable Objects (Ücretsiz Plan)
```bash
cd server
npx wrangler deploy
```
Ardından verilen `wss://<worker-adi>.workers.dev` adresini lobiye veya `?server=` parametresine ekleyebilirsin.
