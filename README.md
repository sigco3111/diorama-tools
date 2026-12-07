# diorama-tools

[diorama-engine](https://github.com/sigco3111/diorama-engine) 게임을 위한 데이터 검증과 도구 모음입니다. MIT 라이선스.

검증기(`diorama-validate`), 참조·번역 점검기(`diorama-lint`), HTML 미리보기(`diorama-preview`)가 있습니다. 에디터, 헤드리스 QA 봇, GLB 톤 맞춤 CLI는 계획 단계입니다.

## diorama-validate

게임의 `data/` 폴더 안 JSON을 엔진 스키마로 검사합니다. 폴더별 스키마는 `characters`, `enemies`, `skills`, `items`, `dialogue`, `world`입니다. 파일마다 오류 경로를 출력하고, 같은 종류 안에서 id가 겹치는지도 확인합니다. 오류가 있으면 종료 코드 1을 돌려주므로 빌드 전 점검으로 쓸 수 있습니다.

```
node bin/validate.js <dataDir> [engineDir]
```

`engineDir` 기본값은 이 저장소 옆의 `../diorama-engine`입니다. 이 폴더 배치(형제 폴더 두 개)를 가정합니다.

### 실제 사용 예 (샤드 아일즈)

```
cd shard-isles
npm run validate      # node ../diorama-tools/bin/validate.js data
19 files checked, 0 failed
```

샤드 아일즈의 캐릭터 3, 적 3, 스킬 7, 아이템 3, 대사 2, 월드 1개 파일이 통과합니다.

## diorama-lint

스키마가 못 잡는 것을 봅니다. 기존 `validate`는 그대로입니다.

```
node bin/lint.js <dataDir> [--i18n src/game/i18n.js] [--host-flags a,b] [--strict] [--json]
```

- 오류(종료 코드 1): 깨진 참조(스킬/스프라이트/대사 next/월드 링크/맵 출구/컷신 script/퀘스트 target/아이템), 누락된 en 번역, 한글 이름이 i18n 사전에 없음, 초상화 PNG 없음, 매니페스트 불일치, 맵 좌표가 격자 밖, 스폰 중복, 대사가 끝나지 않음
- 경고: 도달 불가 대사 노드/월드 노드, 일방 링크, 아무도 세우지 않는 플래그(`--host-flags`로 호스트가 세우는 플래그 지정), 플레이스홀더 id, 이음 플래그 없는 맵 requiresHint
- `--strict`: 경고도 실패로 처리
- 지원 계약: data/{characters,enemies,skills,items,dialogue,world,sprites,quests,events,cutscenes,maps}. 맵은 map v2(grid, zones, exits, requiresHint, events.script), 컷신은 월드 엔진 계약, world 링크는 문자열 또는 {to,flag}.

## diorama-preview

```
node bin/preview.js <dataDir> [out.html] [--game 게임루트] [--i18n 사전.js]
```

월드맵 그래프, 맵(구역/스폰/NPC/출구/이벤트), 대사 흐름(ko/en 병기), 퀘스트, 컷신, 점검 결과를 한 HTML에 그립니다. 게임 폴더에 `assets/fonts/Galmuri11.woff2`가 있으면 한글 글꼴로 씁니다.

## diorama-qa (데이터 로직 QA 봇)

브라우저 없이 데이터와 엔진 순수 로직만으로 진행 불가, 재도전, 보상, 인카운트를 점검합니다. 브라우저 터치 QA는 게임 저장소 쪽(shard-isles/qa)이 맡습니다.

```
node bin/qa.js <dataDir> [--only flags,content,battle,walk,save] [--host-flags a,b] [--seeds 40] [--snapshot save.json] [--baseline 옛_data_폴더] [--strict] [--jsonl out.jsonl]
```

| 검사 | 하는 일 |
|---|---|
| flags | 시작 노드부터 월드 잠금, 컷신 set/unlock, 이벤트 조건을 따라가며 도달 불가 노드/맵/이벤트/flag 게이트를 찾음 |
| content | 진행 불가 퀘스트(대상 없음), 안내 목적지 없음, 보상 0, 연속 인카운트(steps/rate/스폰 위치), 이벤트 전투 재도전 |
| battle | 엔진 ATB와 자동 전투로 그룹별 시드 고정 시뮬레이션: 승률, 끝나지 않는 전투, 연속 4전 소모, 너무 쉬운 보스. 레벨/장비는 반영 안 함(시작 파티 기준) |
| walk | 엔진 cutscene.js/worldmap.js로 스토리 순서대로 실제 재생: 멈춰서 끝나지 않는 컷신, 대사 무한 반복, 건너뛰기로 진행 flag를 잃는 컷신, 선택지별 완주 |
| save | 세이브 JSON(shard-isles-save-v1 + 선택적 world)이 현재 데이터와 맞는지, 옛 data 대비 사라진 id |

--jsonl 한 줄: {scenario, checks:[{id,level,where,msg,pass}], pass, screenshot:null}. 종료 코드 1이면 FAIL.

## 테스트

```
npm test
```

검증기 1개, 점검기·미리보기 4개(test/fixtures/demo는 정상, broken은 의도적 오류).

## 로드맵 (미구현)

- 맵, 적, 이벤트 에디터
- 헤드리스 QA 봇: 전투 시뮬레이션, 플래그 그래프 도달 검사, 세이브 호환성
- GLB 톤 맞춤 CLI

## 구조

```
bin/validate.js         스키마 검증 CLI
bin/lint.js             참조·번역 점검 CLI
bin/preview.js          HTML 미리보기
src/lint.js             점검 로직
bin/qa.js               데이터 로직 QA 봇
src/qa/                 flags, content, battle, walk, save
test/fixtures/          demo, broken
test/validate.test.js   검증기 테스트
```

## 라이선스

MIT. 외부 코드를 가져온 부분은 없습니다.
