# diorama-tools

[diorama-engine](https://github.com/sigco3111/diorama-engine) 기반 게임의 JSON 데이터를 빌드 전에 점검하는 Node.js 명령줄 도구 모음입니다. 스키마 검증, 참조·번역 점검, 진행 불가 탐지 QA 봇, HTML 미리보기를 제공합니다. 외부 패키지 없이 Node 내장 모듈만 쓰며 MIT 라이선스입니다.

[샤드 아일즈](https://github.com/sigco3111/shard-isles)의 데이터(캐릭터 6, 적 66, 스킬 66, 아이템 49, 대사 474, 퀘스트 92, 컷신 99, 맵 30, 월드 1)를 만들고 점검하는 데 실제로 쓰고 있습니다.

| 월드맵 미리보기 | 맵 미리보기 (이음 항구) |
|---|---|
| ![월드맵 미리보기](docs/screenshots/preview-worldmap.png) | ![맵 미리보기](docs/screenshots/preview-map.png) |

## 도구 한눈에 보기

| 명령 | 하는 일 |
|---|---|
| `diorama-validate` | `data/` 안 JSON을 엔진 스키마로 검사하고 id 중복을 찾습니다 |
| `diorama-lint` | 스키마가 못 잡는 깨진 참조, 영문 번역 누락, 도달 불가 노드를 찾습니다 |
| `diorama-qa` | 데이터와 엔진 로직만으로 진행 불가, 전투 밸런스, 컷신 막힘, 세이브 호환을 점검합니다 |
| `diorama-preview` | 월드맵, 맵, 대사, 퀘스트, 컷신, 점검 결과를 HTML 한 장으로 그립니다 |

에디터, GLB 톤 맞춤 CLI는 계획 단계입니다.

## 설치와 실행

필요한 것은 Node.js(개발과 검증은 v22)와 이 저장소 옆에 나란히 둔 `diorama-engine` 폴더입니다. 폴더 배치는 아래와 같다고 가정합니다.

```
작업폴더/
  diorama-engine/   엔진 (스키마와 ATB 전투, 컷신 로직을 불러다 씀)
  diorama-tools/    이 저장소
  shard-isles/      점검할 게임 (data/ 폴더)
```

```
git clone https://github.com/sigco3111/diorama-engine
git clone https://github.com/sigco3111/diorama-tools
npm test                       # diorama-tools 안에서 실행
```

엔진이 다른 곳에 있으면 `validate`는 두 번째 인자로, `qa`의 전투 시뮬레이션은 환경 변수 `DIORAMA_ENGINE_DIR`로 경로를 알려 줍니다. 게임 쪽에서는 `package.json`에 한 줄을 넣어 빌드 전 점검으로 씁니다.

```
"validate": "node ../diorama-tools/bin/validate.js data"
```

## diorama-validate

```
node bin/validate.js <dataDir> [engineDir]
```

폴더별 스키마는 `characters`, `enemies`, `skills`, `items`, `dialogue`, `world`입니다. 파일마다 오류 경로를 출력하고, 같은 종류 안에서 id가 겹치는지도 확인합니다. 오류가 있으면 종료 코드 1을 돌려줍니다.

샤드 아일즈 데이터로 실행한 결과입니다.

```
node bin/validate.js ../shard-isles/data
662 files checked, 0 failed
```

## diorama-lint

```
node bin/lint.js <dataDir> [--i18n src/game/i18n.js] [--host-flags a,b] [--strict] [--json]
```

- 오류(종료 코드 1): 깨진 참조(스킬, 스프라이트, 대사 next, 월드 링크, 맵 출구, 컷신 script, 퀘스트 target, 아이템), 누락된 en 번역, 한글 이름이 i18n 사전에 없음, 초상화 PNG 없음, 매니페스트 불일치, 맵 좌표가 격자 밖, 스폰 중복, 끝나지 않는 대사
- 경고: 도달 불가 대사 노드와 월드 노드, 일방 링크, 아무도 세우지 않는 플래그, 플레이스홀더 id, 이음 플래그 없는 맵 requiresHint
- `--host-flags`: 호스트 코드가 세우는 플래그(전투 승리, 퀘스트 수령 등)를 지정합니다. 데이터 폴더에 `host-flags.json`이 있으면 자동으로 합칩니다.
- `--i18n`: 지정하지 않으면 데이터 폴더 옆 `src/game/i18n.js`를 찾습니다.
- `--strict`: 경고도 실패로 처리합니다. `--json`: 결과를 JSON으로 출력합니다.
- 지원 계약: `data/{characters,enemies,skills,items,dialogue,world,sprites,quests,events,cutscenes,maps}`. 맵은 map v2(grid, zones, exits, requiresHint, events.script), 컷신은 월드 엔진 계약, world 링크는 문자열 또는 `{to,flag}`입니다.

## diorama-qa (데이터 로직 QA 봇)

브라우저 없이 데이터와 엔진의 순수 로직만으로 점검합니다. 브라우저 터치 QA는 게임 저장소 쪽(`shard-isles/qa`)이 맡습니다.

```
node bin/qa.js <dataDir> [--only flags,content,battle,walk,save] [--host-flags a,b] [--seeds 40] [--fights 8] [--party-size 4] [--snapshot save.json] [--baseline 옛_data_폴더] [--strict] [--jsonl out.jsonl]
```

기본값은 `flags,content`입니다. 전투, 걷기, 세이브 검사는 `--only`로 켭니다.

| 검사 | 하는 일 |
|---|---|
| flags | 시작 노드부터 월드 잠금, 컷신 set/unlock, 이벤트 조건을 따라가며 도달 불가 노드, 맵, 이벤트, 플래그 게이트를 찾음 |
| content | 진행 불가 퀘스트(대상 없음), 안내 목적지 없음, 보상 0, 연속 인카운트(steps, rate, 스폰 위치), 이벤트 전투 재도전 |
| battle | 엔진의 ATB 전투와 자동 전투 정책으로 시드 고정 시뮬레이션: 승률, 끝나지 않는 전투, 연속 4전 소모, 너무 쉬운 보스. 레벨과 장비는 반영하지 않고 시작 파티 기준 |
| walk | 엔진의 `cutscene.js`, `worldmap.js`로 스토리 순서대로 실제 재생: 멈춰서 끝나지 않는 컷신, 대사 무한 반복, 건너뛰기로 진행 플래그를 잃는 컷신, 선택지별 완주 |
| save | 세이브 JSON(`shard-isles-save-v1`과 선택적 world)이 현재 데이터와 맞는지, 옛 data 대비 사라진 id |

`--jsonl`의 한 줄은 `{scenario, checks:[{id,level,where,msg,pass}], pass, screenshot:null}` 형식입니다. 하나라도 실패하면 종료 코드 1입니다.

샤드 아일즈 데이터로 다섯 검사를 모두 돌린 결과입니다.

```
node bin/qa.js ../shard-isles/data --only flags,content,battle,walk,save
qa: data:flags pass, data:content pass, data:battle pass, data:walk FAIL, data:save pass | 1 errors, 104 warnings
```

walk 오류 1건은 `tangle_heart` 맵의 이벤트 `heart_gate_open`이 존재하지 않는 컷신을 가리키는 데이터 문제입니다.

## diorama-preview

```
node bin/preview.js <dataDir> [out.html] [--game 게임루트] [--i18n 사전.js]
```

월드맵 그래프(마을은 초록, 던전은 빨강, 일방 링크는 점선), 맵(구역, 스폰, NPC, 출구, 이벤트, 잠금 플래그), 대사 흐름(ko/en 병기), 퀘스트, 컷신, 점검 결과를 한 HTML에 그립니다. 게임 폴더에 `assets/fonts/Galmuri11.woff2`가 있으면 한글 글꼴로 씁니다. 위 스크린샷은 샤드 아일즈 데이터로 만든 미리보기를 헤드리스 Chrome으로 캡처한 것입니다.

## 테스트

```
npm test
```

12개(검증기 1, 점검기와 미리보기 5, QA 봇 6)입니다. `test/fixtures`에는 정상 데이터(`demo`, `qa-good`)와 의도적으로 망가뜨린 데이터(`broken`, `qa-broken`, `coords`, `qa-battle`, `qa-walk`, `saves`)가 있습니다. 전투와 검증 테스트는 옆 폴더의 `diorama-engine`이 필요하고, 걷기 테스트는 `cutscene.js`가 있는 엔진이 아니면 건너뜁니다. 엔진을 옆에 두고 실행한 결과는 12개 중 12개 통과입니다.

## 구조

```
bin/validate.js         스키마 검증 CLI
bin/lint.js             참조, 번역 점검 CLI
bin/qa.js               데이터 로직 QA 봇 CLI
bin/preview.js          HTML 미리보기
src/lint.js             점검 로직
src/qa/                 model, flags, content, battle, walk, save
test/                   validate, lint, qa 테스트와 fixtures
docs/screenshots/       README용 미리보기 캡처
```

## 라이선스

MIT. 외부 코드를 가져온 부분은 없습니다.
