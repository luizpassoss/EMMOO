#!/bin/bash
# Alerta de fora do ar: a cada minuto (timer do systemd), confere o EMMOO pelo mesmo caminho dos usuários dentro do
# servidor — Nginx → app → banco — e publica no CloudWatch (namespace EMMOO):
#   SistemaNoAr   1 = respondeu com o banco ok; 0 = não respondeu, erro ou banco fora
#   DiscoUsadoPct o quanto do disco está ocupado
# O alarme "emmoo-fora-do-ar" manda e-mail se passar 3 minutos sem um 1 — inclusive quando o servidor está desligado e
# nem publica; "emmoo-disco-cheio", se o disco passar de 85%. (Ver deploy/aws/LEIA-ME.md.)
set -uo pipefail
cd /opt/emmoo
SEGREDO=$(grep '^ORIGEM_SEGREDO=' .env | cut -d= -f2-)

NO_AR=0
if curl -fsS -m 10 -H "X-Origem-Emmoo: $SEGREDO" http://127.0.0.1/api/health 2>/dev/null | grep -q '"banco":"ok"'; then
  NO_AR=1
fi
DISCO=$(df --output=pcent / | tail -1 | tr -dc '0-9')

DIMENSAO='[{"Name":"Servidor","Value":"emmoo-producao"}]'
aws cloudwatch put-metric-data --region sa-east-1 --namespace EMMOO --metric-data "[
  {\"MetricName\":\"SistemaNoAr\",\"Value\":$NO_AR,\"Unit\":\"Count\",\"Dimensions\":$DIMENSAO},
  {\"MetricName\":\"DiscoUsadoPct\",\"Value\":$DISCO,\"Unit\":\"Percent\",\"Dimensions\":$DIMENSAO}
]"
