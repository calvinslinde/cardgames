@echo off
rem The second half of a release check, after run_all_ship.bat: the suites that were flaky under load plus every newer game, from a fresh snapshot.
set PYTHONIOENCODING=utf-8
set SUITE_LIMIT=900
if exist C:\lh_fin rmdir /s /q C:\lh_fin
robocopy C:\lakehouse C:\lh_fin /E /XD .wrangler .git /NFL /NDL /NJH /NJS /NP >nul
cd /d C:\lh_fin
if not exist tools\out mkdir tools\out
del /q tools\out\final_*.txt tools\out\final_done 2>nul
py -3.11 tools\run_engines.py > tools\out\final_engines.txt 2>&1
py -3.11 tools\check_assets.py > tools\out\final_assets.txt 2>&1
py -3.11 tools\run_suites.py play_forehead play_liars play_yahtzee play_hearts play_spades play_euchre play_checkers play_ginrummy play_cribbage play_mancala play_codebreaker play_seabattle play_dominoes play_backgammon > tools\out\final_suites.txt 2>&1
set LH_VIEWPORT=1440x900
py -3.11 tools\run_suites.py play_liars play_ginrummy play_cribbage play_mancala play_seabattle play_dominoes play_backgammon play_codebreaker > tools\out\final_desktop.txt 2>&1
set LH_VIEWPORT=844x390
py -3.11 tools\run_suites.py play_ginrummy play_cribbage play_mancala play_codebreaker play_seabattle play_dominoes play_backgammon > tools\out\final_landscape.txt 2>&1
set LH_VIEWPORT=
py -3.11 tools\chaos.py hearts spades euchre dominoes yahtzee farkle liars cabin_fever most_likely_to would_you_rather red_green truth_or_dare roasts blank_slate quiplash catchphrase heads_up charades telestrations telephone_doodles scribblio chronicles > tools\out\final_chaos3.txt 2>&1
py -3.11 tools\chaos.py --phones 2 checkers ginrummy cribbage mancala codebreaker seabattle backgammon > tools\out\final_chaos2.txt 2>&1
echo finished > tools\out\final_done
