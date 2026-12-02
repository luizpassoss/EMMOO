#!/bin/bash
# Atualiza o EMMOO no servidor. Chamado pelo GitHub Actions via SSM (sem SSH), depois que os testes passam:
#   IMAGEM=<conta>.dkr.ecr.sa-east-1.amazonaws.com/emmoo:<commit> bash atualizar.sh
# Escreve o .env a partir do Parameter Store, baixa a imagem nova do ECR, sobe os containers, espera a API
# responder pelo Nginx e instala a rotina de backup diário (RNF07).
set -euo pipefail
cd /opt/emmoo
: "${IMAGEM:?Informe IMAGEM (repositório:versão no ECR)}"
REGIAO=sa-east-1

parametro() { aws ssm get-parameter --region "$REGIAO" --name "/emmoo/$1" --with-decryption --query Parameter.Value --output text; }
# E-mail (alertas de pagamento e "esqueci minha senha"): opcional — sem o parâmetro, fica vazio e o e-mail desligado.
opcional() {
  aws ssm get-parameter --region "$REGIAO" --name "/emmoo/$1" --with-decryption --query Parameter.Value --output text 2>/dev/null || true
}
umask 077
{
  echo "IMAGEM=$IMAGEM"
  echo "JWT_SECRET=$(parametro JWT_SECRET)"
  echo "MYSQL_PASSWORD=$(parametro MYSQL_PASSWORD)"
  echo "MYSQL_ROOT_PASSWORD=$(parametro MYSQL_ROOT_PASSWORD)"
  echo "ORIGEM_SEGREDO=$(parametro ORIGEM_SEGREDO)"
  echo "APP_URL=$(parametro APP_URL)"
  # Entre aspas simples: o Compose não interpreta "$" nem espaços (o remetente tem nome e endereço).
  echo "SMTP_URL='$(opcional SMTP_URL)'"
  echo "EMAIL_REMETENTE='$(opcional EMAIL_REMETENTE)'"
} > .env.novo
mv .env.novo .env

# Backup antes de trocar a versão: ao iniciar, a API alinha as tabelas ao schema novo (prisma db push). Se o backup
# falhar, a atualização para aqui e a versão em uso continua no ar. Na primeira instalação ainda não há banco.
if docker compose ps --status running --services 2>/dev/null | grep -qx db; then
  bash backup.sh
fi

aws ecr get-login-password --region "$REGIAO" | docker login --username AWS --password-stdin "${IMAGEM%%/*}" >/dev/null
docker compose pull --quiet
docker compose up -d --remove-orphans

# A API alinha as tabelas ao iniciar e só então responde; o Nginx exige o cabeçalho do CloudFront.
SEGREDO=$(grep '^ORIGEM_SEGREDO=' .env | cut -d= -f2-)
for tentativa in $(seq 1 60); do
  if curl -fsS -H "X-Origem-Emmoo: $SEGREDO" http://127.0.0.1/api/health >/dev/null 2>&1; then
    echo "EMMOO no ar: $IMAGEM"
    break
  fi
  if [ "$tentativa" = 60 ]; then
    echo "A API não respondeu em 3 minutos. Últimas linhas do log:"
    docker compose logs --tail 60 app
    exit 1
  fi
  sleep 3
done

# Imagens antigas ocupam disco (o servidor tem 12 GB); as versões continuam no ECR para voltar atrás.
docker image prune -af --filter "until=24h" >/dev/null || true

# Backup diário às 3h (horário de Brasília), também depois de um período desligado (Persistent).
install -m 0755 backup.sh /usr/local/bin/emmoo-backup
cat > /etc/systemd/system/emmoo-backup.service <<'UNIDADE'
[Unit]
Description=Backup diário do banco do EMMOO (servidor e S3)
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/emmoo-backup
UNIDADE
cat > /etc/systemd/system/emmoo-backup.timer <<'UNIDADE'
[Unit]
Description=Agenda o backup diário do banco do EMMOO

[Timer]
OnCalendar=*-*-* 03:00:00
RandomizedDelaySec=10m
Persistent=true

[Install]
WantedBy=timers.target
UNIDADE

# Alerta de fora do ar: a cada minuto, a saúde vai para o CloudWatch (os alarmes e o e-mail ficam na AWS).
install -m 0755 saude.sh /usr/local/bin/emmoo-saude
cat > /etc/systemd/system/emmoo-saude.service <<'UNIDADE'
[Unit]
Description=Saúde do EMMOO para o CloudWatch (alerta de fora do ar)
After=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/emmoo-saude
UNIDADE
cat > /etc/systemd/system/emmoo-saude.timer <<'UNIDADE'
[Unit]
Description=Confere a saúde do EMMOO a cada minuto

[Timer]
OnCalendar=*:*:00
AccuracySec=1s

[Install]
WantedBy=timers.target
UNIDADE

systemctl daemon-reload
systemctl enable --now emmoo-backup.timer emmoo-saude.timer >/dev/null
echo "Backup diário agendado: $(systemctl list-timers emmoo-backup.timer --no-legend | awk '{print $1, $2, $3}')"
echo "Saúde para o CloudWatch: $(systemctl is-active emmoo-saude.timer) (a cada minuto)"
