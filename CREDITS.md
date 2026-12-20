# Credits

## Car

"Car Concept" by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, from the
[Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept).
Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Changes: the Khronos and 3D Commerce logos were removed and the number plate
was replaced. `public/assets/car/concept_car.glb` is the original model with
its pictures compressed (see below); the other changes are made when the game
loads it. `concept_car_lod.glb` is a simplified
copy (no interior, fewer triangles, smaller textures) made by
`tools/make-lod.mjs` for traffic and parked cars.

## Driver's hands

The "generic-hand" model (`right.glb`) from the
[WebXR Input Profiles](https://github.com/immersive-web/webxr-input-profiles) assets
(npm `@webxr-input-profiles/assets` 1.0.20), © 2019 Amazon, contributed by Meta.
Licensed under the MIT License (`public/assets/hands/LICENSE.md`).

Changes: posed round the steering wheel and mirrored for the left hand when the
game loads it (`src/car/hands.js`); the open end of the wrist is trimmed off.

## Voice

The driving teacher's and the sat nav's voice (`public/assets/voice`) is
computer-made: every line was read out by the
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) voice model (voice
"bm_fable"), licensed under [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0),
run on a PC with [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT).
`tools/voice-lines.mjs` lists the lines and `tools/voice-make.py` makes the clips.

<!-- real cars: written by tools/prepare-cars.mjs -->
## Real cars

From [Sketchfab](https://sketchfab.com). Changed for the game: simplified, resized,
turned to face forward, wheels split off so they turn, and textures shrunk
(`tools/prepare-cars.mjs`, list in `tools/cars.json`).

- Ferrari F40 LM: "[1989 Ferrari F40 LM](https://sketchfab.com/3d-models/8f67f3c0bbcc4e7084ee7f49cab9c7db)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Ferrari 488 Pista: "[Ferrari 488 Pista Widebody](https://sketchfab.com/3d-models/16c28f5b3ed24991ac3d1208f4a8bc1f)" by [dev365th](https://sketchfab.com/dev365th), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Lamborghini Countach 25th Anniversary: "[1989 Lamborghini Countach 25th Anniversary](https://sketchfab.com/3d-models/75acd9a580574e128c0886d2bc5a2b21)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Pagani Zonda F: "[2006 Pagani Zonda F](https://sketchfab.com/3d-models/b97b72e83d2844128f502cd7cd4ccaa4)" by [JUST GAME](https://sketchfab.com/JUSTGAME), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (copy uploaded as "[Pagani Zonda F](https://sketchfab.com/3d-models/8f0a79fc092c44abb199221a2abed0ca)" by [GT Cars: Hyperspeed](https://sketchfab.com/Car2022))
- Alfa Romeo Giulia Sprint: "[1965 Alfa Romeo Giulia Sprint](https://sketchfab.com/3d-models/3b30a0277a7b45a58496c843e6588212)" by [dagtholander](https://sketchfab.com/dagtholander), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- BMW M3 E92: "[BMW M3 e92 [stance]](https://sketchfab.com/3d-models/c35a14d811b042d792a6da69381f7f80)" by [Black Snow](https://sketchfab.com/BlackSnow02), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Mercedes-AMG GT: "[Mercedes Benz AMG GT](https://sketchfab.com/3d-models/661dcab94455463784651a3ebc63cfb9)" by [Yan Carvalho](https://sketchfab.com/carvalhoyan), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Mercedes-AMG G63: "[Mercedes-Benz G-Class G63 AMG](https://sketchfab.com/3d-models/fa70ea228e5749c2b4951a895385b055)" by [pranav27](https://sketchfab.com/pranav27), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Audi R8 V10: "[2021 Audi R8 V10 Performance Quattro (Type 4S)](https://sketchfab.com/3d-models/8dd1c237238244d1a2a49d764d321b87)" by [supercarmodels](https://sketchfab.com/supercarmodels), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Volkswagen Golf GTI Mk8: "[Volkswagen Golf 8. GTI (A8)](https://sketchfab.com/3d-models/e87d7c0f8937481db236529beb5ecab7)" by [GT Cars: Hyperspeed](https://sketchfab.com/Car2022), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- McLaren P1 GTR: "[Free McLaren P1 GTR](https://sketchfab.com/3d-models/d805bec04cf5407fa7c036c20c726d39)" by [Desiccated_Lemon](https://sketchfab.com/Desiccated_Lemon), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Aston Martin V8 Vantage V600: "[Aston Martin V8 Vantage V600](https://sketchfab.com/3d-models/62abad1d15954dba98681fd382b8f89b)" by [Alex.Ka.](https://sketchfab.com/Alex.Ka.), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) (copy uploaded as "[Aston Martin V8 Vantage V600](https://sketchfab.com/3d-models/cbdba425723b4f6b94513d9fad4e72a9)" by [ChoochooLi-sketchfab](https://sketchfab.com/ChoochooLi-sketchfab))
- Bentley Continental GT V8: "[2014 Bentley Continental GT V8](https://sketchfab.com/3d-models/c4094bd0fea64777a7572f5384d9eedd)" by [Galaxy Car Showroom](https://sketchfab.com/adrianaflak09), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Mini Cooper S: "[Mini Cooper S](https://sketchfab.com/3d-models/b262744901a04cda823f17289d1a4847)" by [cenobyte](https://sketchfab.com/cenobyte), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Bugatti Chiron Super Sport 300+: "[Bugatti Chiron Super Sport 300+](https://sketchfab.com/3d-models/24c595760e194e63bcfc96508338fd3a)" by [kevin (ケビン)](https://sketchfab.com/sohyalebret), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Koenigsegg One:1: "[Koenigsegg One:1](https://sketchfab.com/3d-models/b4e5a4c5fa5d4d45acd6715d3325254f)" by [iSteven](https://sketchfab.com/OneSteven), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Nissan GT-R R35: "[Nissan Skyline GTR r35](https://sketchfab.com/3d-models/7b142ea3376e4811a326256c59bbc7a2)" by [Black Snow](https://sketchfab.com/BlackSnow02), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Toyota Supra Mk4: "[Toyota Supra mk4](https://sketchfab.com/3d-models/8bebdee25b774067929bb33e648533ac)" by [Black Snow](https://sketchfab.com/BlackSnow02), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Subaru Impreza WRX STI: "[Subaru Impreza WRX STi 2004 Custom](https://sketchfab.com/3d-models/08296bc950364621b6174a3078bb19e0)" by [Mac CGI](https://sketchfab.com/MACCGI), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Ford GT: "[2006 | Ford GT LM Spec ll Test Car](https://sketchfab.com/3d-models/dd6c3effdb1e43ecadace447ccbda68d)" by [kevin (ケビン)](https://sketchfab.com/sohyalebret), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Ford Mustang convertible: "[1965 Ford Mustang Convertible](https://sketchfab.com/3d-models/05f2a294087541ab82f681136d134344)" by [Kristian LaGrange](https://sketchfab.com/kristian123), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Chevrolet Corvette C8 Stingray: "[2019 Chevrolet Corvette C8 Stingray](https://sketchfab.com/3d-models/790c40ccff6843eab0b7b4bd18421ff8)" by [Hari](https://sketchfab.com/Hari31), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Dodge Challenger SRT: "[( FREE ) Dodge Challenger SRT](https://sketchfab.com/3d-models/38a1fd572beb433fa2d26d8c1070c8fa)" by [SDC PERFORMANCE](https://sketchfab.com/Lambo_SC04), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Ford F-150 Raptor: "[2018 Ford F-150 Raptor](https://sketchfab.com/3d-models/096aa1ba46984eeeb196b75f4d213a0a)" by [Galaxy Car Showroom](https://sketchfab.com/adrianaflak09), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Porsche 911 GT3: "[Porsche 911 GT3](https://sketchfab.com/3d-models/78d5c47ab2554c2592b7e499179a0792)" by [ChevroletSS](https://sketchfab.com/ChevroletSS), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Nissan Skyline GT-R R34: "[2002 Nissan Skyline R34 GT-R](https://sketchfab.com/3d-models/bb7b67852aee412eacc9c97270886a50)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (copy uploaded as "[Nissan Skyline R34 GTR 2002 | www.vecarz.com](https://sketchfab.com/3d-models/03907515f2e24316b6fefa3ebdd4dd0a)" by [heynic](https://sketchfab.com/heynic))
- Toyota Sprinter Trueno GT-Apex AE86: "[Toyota GT Apex Trueno (AE86) Stock JDM](https://sketchfab.com/3d-models/552435085b5a4e20a0e89150c3c0f292)" by [Raain86](https://sketchfab.com/Raain86), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Honda NSX-R: "[1997 Honda NSX-R](https://sketchfab.com/3d-models/8f14f09f5290447e85e9dc7e23e85c29)" by [Galaxy Car Showroom](https://sketchfab.com/adrianaflak09), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Mazda RX-7 (FD): "[Mazda RX-7](https://sketchfab.com/3d-models/45cb02e634ed477a9a04bb19813443f2)" by [wallon](https://sketchfab.com/realwallon), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Mitsubishi Lancer Evolution IX: "[Mitsubishi Lancer Evolution IX](https://sketchfab.com/3d-models/ee88ad9414884bdabaf0658943ac339b)" by [Benit Kibabu](https://sketchfab.com/benitkibabu), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Ferrari Testarossa: "[1984 Ferrari Testarossa (f110)](https://sketchfab.com/3d-models/16b3c7c010b742acb3f18d0e1be64ac7)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Ferrari 250 GTO: "[1962 Ferrari 250 GTO](https://sketchfab.com/3d-models/500aca7ef92c4a79b5026f6c8fc51ac3)" by [OUTPISTON](https://sketchfab.com/outpiston), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) (copy uploaded as "[1962 Ferrari 250 GTO](https://sketchfab.com/3d-models/b12954e759df43e882a0136c1403a800)" by [Tyler_Dave](https://sketchfab.com/Tyler_Dave))
- Ferrari 458 Spider: "[2013 Ferrari 458 Spider](https://sketchfab.com/3d-models/d12eab5e5c6d421da468e1c348a860a6)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Lamborghini Gallardo: "[Lamborghini Gallardo 2010](https://sketchfab.com/3d-models/ff0eb2242d0e42eb8b7034b4db639e56)" by [Artem P](https://sketchfab.com/temp0.crazy), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Lamborghini Huracán Super Trofeo Evo: "[2018 Lamborghini Huracan Super Trofeo Evo](https://sketchfab.com/3d-models/81aac998681246dbb89bb7f0751a2195)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Fiat Nuova 500 F: "[Fiat Nuova 500F](https://sketchfab.com/3d-models/0d1548037b7641f2b8fb32da8556018e)" by [freeReef](https://sketchfab.com/freeReef), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Porsche 918 Spyder: "[Porsche 918 Free](https://sketchfab.com/3d-models/ec8eebcdbf534bbba151375b9992f6d7)" by [Black Snow](https://sketchfab.com/BlackSnow02), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- BMW M5 E39: "[BMW E39 Free](https://sketchfab.com/3d-models/531a5a93da5d493d9918eb36f011c20d)" by [Black Snow](https://sketchfab.com/BlackSnow02), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Audi Quattro: "[1980 Audi Ur Quattro](https://sketchfab.com/3d-models/b9ccdd8ddc154ee99ab153794042fd07)" by [Robert Doman](https://sketchfab.com/RDoman), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- McLaren Senna: "[2019 McLaren Senna](https://sketchfab.com/3d-models/6924eb7b4dde44b19d87c8c31edc74b4)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Jaguar E-Type: "[Jaguar E_TYPE](https://sketchfab.com/3d-models/32aa25ea6e1b40f395b2aff33ca0a279)" by [Nommoc](https://sketchfab.com/kikumi), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Land Rover Defender 110 Double Cab: "[Land Rover Defender 110 Double Cab Pick Up](https://sketchfab.com/3d-models/0fbbc07768a5456c9f6f8c9c7e048d28)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Lexus LFA: "[2010 Lexus LFA](https://sketchfab.com/3d-models/05900382647c42d19ab925f23eabca62)" by [supercarmodels](https://sketchfab.com/supercarmodels), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Chevrolet Camaro 50th Anniversary: "[2017 Chevy Camaro 50th Anniversary](https://sketchfab.com/3d-models/3561f21d49cd45a18cfee52611f843a4)" by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Chevrolet Impala: "[Chevrolet Impala 1967- supernatural](https://sketchfab.com/3d-models/cb03ce730658410499f084c493f142bd)" by [Negrin](https://sketchfab.com/negrin), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Dodge Viper SRT: "[Dodge Viper SRT [Free]](https://sketchfab.com/3d-models/b4234b7970fa464faaecaf637acb0912)" by [Black Snow](https://sketchfab.com/BlackSnow02), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Tesla Model 3: "[Tesla M3 model](https://sketchfab.com/3d-models/3a602469d7874d1397efa67182198705)" by [wintrez](https://sketchfab.com/wintrez), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Renault Clio: "[2023 Renault Clio](https://sketchfab.com/3d-models/a5fe97bea44040dfa25a7082a54073b0)" by [tonielpro520](https://sketchfab.com/tonielpro520), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Vauxhall Corsa: "[Opel Corsa E 2014-2019](https://sketchfab.com/3d-models/edd5c524d2404267bd28dac41a3cd08a)" by [Merc_TV](https://sketchfab.com/szymonpasterczyk), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Vauxhall Zafira: "[Opel Zafira B 2005-2014](https://sketchfab.com/3d-models/d73fa054fab44bb0bb3883113e8a09c0)" by [Merc_TV](https://sketchfab.com/szymonpasterczyk), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Renault Captur: "[Renault Captur MK1 2013-2019](https://sketchfab.com/3d-models/91f68c62ee8d4d76aa8076d08d2b4475)" by [Merc_TV](https://sketchfab.com/szymonpasterczyk), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
<!-- end of real cars -->

## Sky and surfaces

From [Poly Haven](https://polyhaven.com), all CC0 (public domain):

- Sky: kloofendal_38d_partly_cloudy_puresky (sun brightness reduced)
- Grass: rocky_terrain_02
- Rock: aerial_rocks_02
- Road: asphalt_02
- Pavement and roofs: square_concrete_pavers
- Walls: white_plaster_02, red_brick_03
- Bark: bark_brown_02
- Sand and beaches: coast_sand_01
- Pyramids, clock tower and Tower Bridge: sandstone_blocks_04
- Leaves: from the jacaranda_tree and fir_tree_01 models

## Made by the game itself

The landmarks, town buildings, people, bridges, sea ripples and all sounds
are generated in code; there are no outside files for them.

## Engine

Made with [Babylon.js](https://www.babylonjs.com) (Apache 2.0).

## Picture compression

Most pictures are stored as KTX2 files so they stay small in graphics memory.
They are made by `tools/compress-textures.mjs` with the
[Basis Universal](https://github.com/BinomialLLC/basis_universal) encoder
(Apache 2.0, © Binomial LLC), via the `ktx2-encoder` package (MIT). The game
unpacks them with Babylon.js's KTX2 reader, which includes Basis Universal and
Zstandard (BSD); those files are in `public/assets/ktx2/` with their licence.
