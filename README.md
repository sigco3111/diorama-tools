# diorama-tools

[diorama-engine](https://github.com/sigco3111/diorama-engine) 게임을 위한 데이터 검증과 도구 모음입니다. MIT 라이선스.

현재는 **데이터 검증기 하나**만 있습니다. 에디터, 헤드리스 QA 봇, GLB 톤 맞춤 CLI는 계획 단계입니다.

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

## 테스트

```
npm test
```

올바른 데이터는 통과(종료 코드 0)하고 깨진 데이터(잘못된 id, 빈 능력치)는 실패(종료 코드 1)하는지 확인하는 테스트 1개가 있습니다.

## 로드맵 (미구현)

- 맵, 적, 이벤트 에디터
- 헤드리스 QA 봇: 전투 시뮬레이션, 플래그 그래프 도달 검사, 세이브 호환성
- GLB 톤 맞춤 CLI

## 구조

```
bin/validate.js         검증 CLI
test/validate.test.js   검증기 테스트
```

## 라이선스

MIT. 외부 코드를 가져온 부분은 없습니다.
