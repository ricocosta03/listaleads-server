# ListaLeads — Servidor de Licenças

API simples para gerenciar licenças do ListaLeads via Kiwify.

---

## Deploy no Render.com (grátis)

### 1. Crie conta no GitHub e suba este código
- Crie repositório privado no GitHub chamado `listaleads-server`
- Suba os arquivos `server.js`, `package.json` e `README.md`

### 2. Crie conta no Render.com
- Acesse render.com e crie conta gratuita
- Clique em **New → Web Service**
- Conecte seu GitHub e selecione o repositório `listaleads-server`
- Configurações:
  - **Environment:** Node
  - **Build Command:** `npm install`
  - **Start Command:** `node server.js`
  - **Instance Type:** Free

### 3. Configure a variável de ambiente
- Em Settings → Environment Variables, adicione:
  - `WEBHOOK_SECRET` = uma senha secreta sua (ex: `listaleads-abc123xyz`)

### 4. Anote a URL do servidor
- Após o deploy, o Render fornece uma URL tipo: `https://listaleads-server.onrender.com`
- Guarde essa URL — você precisará dela na extensão e no Kiwify

---

## Manter servidor sempre ativo (UptimeRobot)

O plano free do Render dorme após 15 min de inatividade.

1. Crie conta gratuita em uptimerobot.com
2. Adicione novo monitor:
   - **Type:** HTTP(s)
   - **URL:** `https://seu-servidor.onrender.com/health`
   - **Interval:** 5 minutes
3. Pronto — servidor nunca mais dorme!

---

## Configurar webhook no Kiwify

1. No painel do Kiwify, vá em seu produto → **Integrações → Webhook**
2. Adicione a URL: `https://seu-servidor.onrender.com/webhook/kiwify`
3. Selecione os eventos: **Compra aprovada**, **Reembolso**, **Cancelamento**

---

## Rotas disponíveis

| Rota | Método | Descrição |
|------|--------|-----------|
| `/health` | GET | Health check (UptimeRobot aponta aqui) |
| `/verify?email=X&key=Y` | GET | Extensão verifica se licença é válida |
| `/webhook/kiwify` | POST | Kiwify envia compras/cancelamentos |
| `/admin/licenses?key=Y` | GET | Lista todas as licenças |
| `/admin/set` | POST | Ativar/desativar licença manualmente |

---

## Ativar licença manualmente (teste ou cortesia)

```bash
curl -X POST https://seu-servidor.onrender.com/admin/set \
  -H "Content-Type: application/json" \
  -d '{
    "key": "sua-chave-secreta",
    "email": "cliente@email.com",
    "name": "Nome do Cliente",
    "status": "active"
  }'
```

---

## Ver todas as licenças

Abra no navegador:
```
https://seu-servidor.onrender.com/admin/licenses?key=sua-chave-secreta
```
