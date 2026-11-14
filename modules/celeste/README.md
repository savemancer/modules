# Celeste

Слоты `0.celeste`, `1.celeste`, `2.celeste` (не `settings.celeste`). **Закройте игру** перед заменой.

## Формат

XML (.NET XmlSerializer), корень `<SaveData>`. Модуль меняет только текст прямых потомков корня
(`UnlockedAreas`, `CheatMode`, `AssistMode`, `VariantMode`, `TotalDeaths`, `TotalJumps`, `TotalWallJumps`, `TotalDashes`);
одноимённые теги внутри `<Areas>` не затрагиваются. Показываются только поля, которые есть в файле.

## Статус

**experimental** — синтетический файл. Нужна проверка на настоящих сейвах.
