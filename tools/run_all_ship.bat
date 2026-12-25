@echo off
rem The whole regression for a release, run from a snapshot folder (C:\lh_reg) so work can go on in C:\lakehouse meanwhile.
rem   ssh desktop 'wmic process call create "cmd /c C:\lakehouse\tools\run_all_ship.bat"'      then read C:\lh_reg\tools\out\ship_*.txt and the "done" marker
set PYTHONIOENCODING=utf-8
if exist C:\lh_reg rmdir /s /q C:\lh_reg
robocopy C:\lakehouse C:\lh_reg /E /XD .wrangler .git /NFL /NDL /NJH /NJS /NP >nul
cd /d C:\lh_reg
if not exist tools\out mkdir tools\out
del /q tools\out\ship_*.txt tools\out\ship_done 2>nul
py -3.11 tools\run_engines.py > tools\out\ship_engines.txt 2>&1
py -3.11 tools\check_assets.py > tools\out\ship_assets.txt 2>&1
py -3.11 tools\run_suites.py play_yahtzee play_farkle play_liars play_cards play_party play_forehead play_watch play_catchphrase play_chain play_scribble play_chronicles play_hearts play_spades play_euchre play_checkers > tools\out\ship_suites.txt 2>&1
set LH_VIEWPORT=1440x900
py -3.11 tools\run_suites.py play_yahtzee play_farkle play_liars play_cards play_hearts play_checkers > tools\out\ship_desktop.txt 2>&1
set LH_VIEWPORT=844x390
py -3.11 tools\run_suites.py play_hearts play_spades play_euchre play_checkers play_liars > tools\out\ship_landscape.txt 2>&1
set LH_VIEWPORT=
py -3.11 tools\chaos.py > tools\out\ship_chaos.txt 2>&1
py -3.11 tools\smoke_dice.py > tools\out\ship_dice.txt 2>&1
echo finished > tools\out\ship_done
