// .bin 가중치를 웹페이지용 weights.js 로 변환: node pack.js w.bin 스텝수
const fs = require('fs'); fs.writeFileSync(__dirname + '/weights.js', `var WEIGHTS={steps:${+process.argv[3] || 0},w:"${fs.readFileSync(process.argv[2]).toString('base64')}"};\n`);
