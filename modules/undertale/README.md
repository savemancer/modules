# Undertale

`file0` — основное сохранение. **Закройте игру** перед заменой. Файлы `file8`, `file9` и `undertale.ini` модуль не правит.

## Формат

Текст, одно значение на строку (~549 строк). Используемые строки (нумерация с 1): 1 — имя, 2 — LV, 3 — макс. HP,
10 — EXP, 11 — золото, 12 — убийства. Остальные строки и переводы строк сохраняются как есть.
Раскладка — по открытым редакторам [UndertaleSaveEditor](https://github.com/Cofeiini/UndertaleSaveEditor) и
[Flowey's Time Machine](https://github.com/crumblingstatue/FloweysTimeMachine) (код не заимствован).

При смене LV модуль ставит макс. HP по формуле игры: 16 + 4 × LV (на LV 20 — 99).

## Статус

**experimental** — синтетический файл. Нужна проверка на настоящем `file0`.
