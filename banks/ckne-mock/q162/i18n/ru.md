<!-- options-digest: 8b650e7992bc -->

## Question

Dashboard показывает резкий рост NXDOMAIN в CoreDNS, и команда подозревает атаку. Все запросы выглядят как api.stripe.com.default.svc.cluster.local. Каков правильный диагноз?

## Options

- CoreDNS не хватает памяти
- CoreDNS скомпрометирован
- DNS tunneling attack
- Норма: расширение ndots:5

## Solution

**Норма: расширение ndots:5** — правильный ответ: Перед выводом об атаке проверьте суффиксы неуспешных запросов. Если это внешнее имя плюс search domains кластера, причина — ndots. Метрика NXDOMAIN без такого контекста создаёт ложные тревоги.
