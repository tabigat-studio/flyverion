# Архитектура

## Модули

| Модуль | Файл |
|---|---|
| AircraftModel | `src/aircraft/view/AircraftModel.ts` |
| AircraftFlightPhysics | `src/aircraft/physics/flightModel.ts`, `aerodynamics.ts` |
| AircraftControls | `src/controls/` |
| AircraftEngine | `src/aircraft/physics/engine.ts` |
| AircraftPropeller | `src/aircraft/view/AircraftPropeller.ts` |
| AircraftLandingGear | `src/aircraft/physics/landingGear.ts` |
| AircraftCamera / Audio / Animation / Panel | `src/aircraft/view/` |

Окружение лежит в `src/world/`: небо и свет (`sky`), процедурные PBR-текстуры (`textures`), объекты с инстансингом (`scenery`, `instances`), огни (`lights`), зеркало для воды (`water`), постобработка и уровни качества (`effects`). Все текстуры создаются кодом, чужих ресурсов нет.

Аэропорты: `tools/airports/build.py` собирает `src/geo/airports.json`, `src/geo/airports.ts` переводит полосы в локальные метры (плоская земля, высота аэродрома учитывается в атмосфере), `src/world/airfield.ts` строит полосы, номера, огни и PAPI.

Земля: `src/world/earth/tiles.ts` (тайлы Web Mercator, высоты, выравнивание у полос; без отрисовки, с тестами) и `earth.ts` (квадродерево уровней 9–14, юбки против щелей, загрузка по 6 плиток). Физика берёт высоту из той же сетки, что и отрисовка.

Новый самолёт: `FlightConfig` в `src/aircraft/definitions/` и свой GLB. Для планера понадобится конфигурация без двигателя и новые силы (буксир, лебёдка, воздушные тормоза), это ещё не сделано.

Физика не зависит от Babylon.js и тестируется без браузера. CesiumJS пока используется только в тестах координат.

## Соглашения

- Единицы СИ, суффикс в имени (`M`, `Kg`, `Kw`, `Deg`).
- Мир: геодезические координаты WGS84. Отрисовка: локальная система рядом с самолётом (x — восток, y — вверх, z — север).
- Физика: фиксированный шаг 1/240 с. Мир NED, оси самолёта x вперёд, y вправо, z вниз. Сцена: x восток, y вверх, z север.

## Ещё не проверено

- Совместная работа Babylon.js и CesiumJS: [ADR 0001](docs/adr/0001-rendering-babylon-cesium.md).
- Упаковка под Windows, iOS и Android. Сейчас это веб-приложение; на реальных iOS и Android оно не запускалось.
