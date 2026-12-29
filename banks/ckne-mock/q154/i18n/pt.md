<!-- options-digest: 29309de73598 -->

## Question

Uma NetworkPolicy tem policyTypes: [Ingress], mas o autor também escreveu um bloco egress: [...] no spec. Qual é o efeito do bloco egress?

## Options

- É aplicado normalmente
- Bloqueia todo o egress
- Gera erro de validação
- É aceito, mas ignorado

## Solution

**É aceito, mas ignorado** é a resposta correta: O enforcement segue `policyTypes`, não a presença das seções. Regras de egress "decorativas" passam despercebidas em review — pegadinha frequente em auditorias e provas.
