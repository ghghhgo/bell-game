# 종이 울리면 (오리지널 학교 좀비 게임 + 강화학습)

- index.html : 더블클릭하면 게임이 열립니다
- core.js : 역할군, 적, 맵, 보스, 관측, 신경망, PPO. 맨 위 숫자와 맵 함수(stacks, vault, onair, control)를 바꾸면 게임이 바뀝니다
- node train.js 10 : Node만으로 10분 학습. weights.js를 덮어쓰니 먼저 복사해 두세요
- node eval.js 500 : 맵마다 500판 클리어율 비교

## 빠른 학습 (리눅스/WSL, gcc 필요)
gcc -O3 -march=native -ffast-math -fopenmp fast.c -o fast -lm
./fast 20 211 w.bin             # 20분 학습. 211은 관측 크기(core.js의 OBS)
./fast 10 211 w2.bin w.bin 0.95 # 이어서 학습
node pack.js w2.bin 48000000    # weights.js로 변환 (숫자는 표시용 스텝 수)

규칙을 바꾸면 다시 학습해야 합니다.
