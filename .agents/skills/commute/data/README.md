# 수도권 철도 데이터

출퇴근 경로를 지도에 그릴 때(`../scripts/route-shape.ts`) 인터넷 없이 쓰는 노선 모양, 역, 지하철 출구 좌표다.

| 파일 | 내용 | 크기 |
|---|---|---|
| `rail-lines.json` | 노선 33개의 선로 조각(경도, 위도 목록). 방향과 급행이 다른 같은 노선은 한 노선으로 묶었고, 점은 5m 오차로 줄였다 | 약 330KB |
| `rail-stations.json` | 역 805곳의 이름과 좌표(노선마다 따로 찍힌 점 포함) | 약 26KB |
| `rail-exits.json` | 지하철 출구 3062곳의 번호와 좌표 | 약 75KB |

범위는 남위 36.9, 서경 126.3, 북위 38.3, 동경 127.9(서울, 인천, 경기 대부분)다. 이 밖의 노선과 역은 Overpass로 받는다.

## 출처와 라이선스

OpenStreetMap 기여자의 데이터이고, Overpass API(overpass-api.de)로 받았다. 라이선스는 ODbL 1.0이다.
(c) OpenStreetMap contributors. https://www.openstreetmap.org/copyright

이 파일들을 가공해 다시 나눌 때도 같은 출처와 라이선스를 밝힌다.

## 다시 만들기

노선이 새로 생기거나 바뀌었을 때만 다시 만든다. Overpass 서버를 세 번 부르고 몇 분 걸린다.

```
node .agents/skills/commute/scripts/build-rail-data.ts
```
