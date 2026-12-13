#!/bin/bash
# Compress Blender's GLBs for the game: meshopt geometry, WebP textures (512 max), no simplifying.
# Models whose named parts the game moves or finds keep their nodes (no join/flatten).
# usage: blender/optimize.sh <blender out dir> name...   (writes public/models/<name>.glb)
set -e
IN=$1; shift
GT=${GT:-npx -y @gltf-transform/cli@4}
KEEP=" lamp street doors fixtures venues restaurant store items car_* bike_* door_* fridge_door streetprops scooter kitchen shop "
for n in "$@"; do
  extra=""
  case "$KEEP" in *" $n "*) extra="--join false --flatten false";; esac
  for k in $KEEP; do case "$n" in $k) extra="--join false --flatten false";; esac; done
  $GT optimize "$IN/$n.glb" "public/models/$n.glb" --compress meshopt --texture-compress webp --texture-size 512 --simplify false --instance false --palette false $extra > /dev/null
  echo "$n $(($(stat -c %s public/models/$n.glb) / 1024)) KB"
done
