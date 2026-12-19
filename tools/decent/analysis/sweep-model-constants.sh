# usage: sweep.sh Vfill_DE1 Vair wet dryR n
f=/tmp/exp/src/classes/decent/decentShotModel.ts
cp /home/claude/beanconqueror/src/classes/decent/decentShotModel.ts $f
cp /home/claude/beanconqueror/src/classes/decent/decentMachine.ts /tmp/exp/src/classes/decent/decentMachine.ts
sed -i "s/AIR_VOLUME = 10;/AIR_VOLUME = $2;/; s/SATURATION_EXPONENT = 1.3;/SATURATION_EXPONENT = $5;/; s/wettingVolumePerGram: 1.05,/wettingVolumePerGram: $3,/; s/dryResistance: 0.05,/dryResistance: $4,/" $f
sed -i "s/fillVolume: 15,/fillVolume: $1,/" /tmp/exp/src/classes/decent/decentMachine.ts
cd /tmp/an && npx esbuild src/profdrive_exp.ts --bundle --platform=node --outfile=pde.js --log-level=error && node pde.js | grep -E "==|real|model" | sed 's/  W@end/ W/'
