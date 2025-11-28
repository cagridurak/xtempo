# Jira Tempo Alternative

![Uygulama Ekran Görüntüsü](https://via.placeholder.com/800x400?text=Uygulama+Ekran+Goruntusu)

Modern web arayüzü ile Jira worklog yönetimi.

## 🚀 Kurulum

### 1. Node.js Yükleme

**Ubuntu/Debian:**
```bash
sudo apt-get install -y nodejs
```

**Fedora:**
```bash
sudo dnf install nodejs
```

### 2. Projeyi Hazırlama

```bash
# Bağımlılıkları yükle
npm install

# .env dosyasını oluştur
cp .env.example .env
```

### 3. Ayarlar

`.env` dosyasını düzenleyin:
```env
JIRA_URL=https://jira.sirketiniz.com
JIRA_USERNAME=kullanici.adi
JIRA_PASSWORD=sifre
PORT=3000
```

### 4. Başlatma

```bash
npm start
```
Tarayıcıda: `http://localhost:3000`

