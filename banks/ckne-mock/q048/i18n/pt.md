<!-- options-digest: cde1a742caf0 -->

## Question

Para rastrear uma requisição fim-a-fim através de gateway → serviço A → serviço B, qual técnica é usada?

## Options

- Ping com timestamps sincronizados por NTP
- SNMP polling nos switches
- kubectl logs -f em todos os pods
- Tracing, propagando traceparent

## Solution

**Tracing, propagando traceparent** é a resposta correta: Tracing distribuído correlaciona spans de cada salto; sem propagar o header `traceparent` (W3C Trace Context), os spans ficam órfãos. É a ferramenta certa para achar onde a latência acontece.
