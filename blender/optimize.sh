#!/bin/bash
# Compress Blender's GLBs for the game: meshopt geometry, WebP textures (512 max). Vehicles and street furniture
# (many on screen at once) are simplified within 0.1% of their size — no visible change, far fewer triangles.
# Models whose named parts the game moves or finds keep their nodes (no join/flatten).
# usage: blender/optimize.sh <blender out dir> name...   (writes public/models/<name>.glb)
set -e
IN=$1; shift
GT=${GT:-npx -y @gltf-transform/cli@4}
SIMPLE=" kart car_* bike_* bus truck scooter street "
KEEP=" kart lamp street city park apt storefront lot roads garage lift stairs roof aptkit rkit vkit lifekit kitkit ware gearkit foodpack dishes doors fixtures venues restaurant store items car_* bike_* door_* fridge_door streetprops scooter kitchen shop stickman mall trailer "
for n in "$@"; do
  extra=""
  case "$KEEP" in *" $n "*) extra="--join false --flatten false";; esac
  for k in $KEEP; do case "$n" in $k) extra="--join false --flatten false";; esac; done
  simp="--simplify false"
  for k in $SIMPLE; do case "$n" in $k) simp="--simplify true --simplify-error ${SIMPLIFY_ERROR:-0.001} --simplify-ratio 0";; esac; done
  $GT optimize "$IN/$n.glb" "public/models/$n.glb" --compress meshopt --texture-compress webp --texture-size 512 $simp --instance false --palette false $extra > /dev/null
  echo "$n $(($(stat -c %s public/models/$n.glb) / 1024)) KB"
done
