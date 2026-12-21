# Pesquisa de dor do usuário (Mozart)

Fonte: Google Doc "Hevy: challenge", de Mozart (moralesmozart). Convertido em 2026-12-21. Texto original em inglês, citações preservadas.

## O que as reviews dizem que falta
Hevy is rated 4.9 on the US App Store (110K ratings) and 4.9 on Google Play (about 304K reviews). The visible store reviews are mostly praise for easy logging. The pain shows up more clearly on Reddit, in a few store reviews, and in Hevy’s own decision to ship a logging keyboard.

### Atrito no logging
On r/Hevy, a March 2026 post said: “It’s so time consuming to put in my reps and weights most days… I just don’t do it most of the time.” The live JSON now shows the post body as removed. The quote is from the indexed page text. The comments, which were still readable, mostly told the poster to log during rest. [Thread](https://www.reddit.com/r/Hevy/comments/1rl0tc6/tired_of_inputting_my_sets_and_reps_anyone_just/)

“I always start my session like: yeah i’m gonna track everything on hevy today, then 20 mins later i’m too busy surviving my sets to remember to hit log.” [Anyone else forget to log mid workout?](https://www.reddit.com/r/Hevy/comments/1o8lq2v/anyone_else_forget_to_log_mid_workout/)

A September 2026 feature request: “Sometimes when I’m really in the flow of a workout, I finish a set and completely forget to enter my weight/reps afterwards.” The same post asked for a remaining-sets count before Finish. [Thread](https://www.reddit.com/r/Hevy/comments/1wlie1j/small_qol_feature_request_show_remaining_sets/)

An App Store review: “There are times I forget to complete each set as I go along, and have to click the check mark each time.” The reviewer called a complete-all-sets action “not an inconvenience” but useful. [Irish App Store listing](https://apps.apple.com/ie/app/hevy-gym-tracker-workout-log/id1458862350)

A Google Play review on 16 Dec 2026 said the drawback was having to enter reps when adding the exercise, and that a failed third set has to be deleted, so it is not recorded. [Spanish Play listing](https://play.google.com/store/apps/details?id=com.hevy&hl=es_US&gl=ES)

After Hevy replaced the number pad, users said the new layout “completely broke my muscle memory,” and one person said backspace in the decimal’s old place made them “screw up 100% of my first attempts at entering a fractional value.” [Native numerical keyboard no longer used?](https://www.reddit.com/r/Hevy/comments/1xj98rt/native_numerical_keyboard_no_longer_used/)

Watch logging is the other logging failure. An Australian App Store review: the watch sync “has been breaking during almost every workout,” and sometimes “it has erased everything I just entered and I have to re enter it all again.” [Australian App Store listing](https://apps.apple.com/au/app/hevy-workout-tracker-gym-log/id1458862350) A Reddit comment in August 2026: when the watch finally synced, “it whipped out everything I had recorded on my phone.” [Synch issues unbearable](https://www.reddit.com/r/Hevy/comments/1vmmrjh/synch_issues_unbearable/)

Automatic counting is requested and distrusted. One Wear OS user asked for rep counting because “having to spin the crown for weights and sets slows me down.” Replies said watch counters are “still not too reliable” and “more of a hassle than benefit.” [Automatic Rep Counting](https://www.reddit.com/r/Hevy/comments/1x0q65i/automatic_rep_counting/)

Voice logging gets a hard no from several lifters: “the gym is a loud place,” and “voice input is a no for me in the gym.” [Voice-logging thread](https://www.reddit.com/r/Hevy/comments/1jz8klz/been_using_hevy_for_a_year_now_building_something/)

The other side of the same threads: people who already use a routine say logging is one checkmark, last weights autofill, and not logging “defeats the purpose of the app.” A recent US App Store review said: “I can see exactly what I lifted last time, log sets fast.” That review feed is here: [iTunes customer reviews](https://itunes.apple.com/us/rss/customerreviews/id=1458862350/sortBy=mostRecent/json).

### Reclamações de analytics (separadas)
These are about seeing progress, not about entering a set.

“The X-axis on graphs are not time adjusted… This gives a wrong impression.” [Graphs and Data in Hevy](https://www.reddit.com/r/Hevy/comments/1fvy81l/graphs_and_data_in_hevy/)

“I would like to see 1RM graphs for selected exercises… at the Home Screen.” Progress charts exist, and one user said they are “buried in the settings → statistics.” [2025 wishlist](https://www.reddit.com/r/Hevy/comments/1hsvdh9/hevy_app_2025_wishlist_for_devs/)

A former Strong user missed seeing volume versus the last time they did the exercise “within the workout session.” Same graphs thread.

Free accounts lose older history. One user wrote that exercise history had been erased; a reply said free history is capped at 3 months. [History erased](https://www.reddit.com/r/Hevy/comments/1dvfmzf/history_erased/) The help centre’s free-versus-Pro table matches that cap: free history up to 3 months. [2026 features guide](https://help.hevyapp.com/hc/en-us/articles/33106320824727-Everything-You-Need-to-Know-About-the-Hevy-App-2026-Features-Guide)

Hevy’s January 2026 recap said logging and analytics were both 2026 priorities, and users again asked for time-based chart axes. [2025 Hevy Recap](https://www.reddit.com/r/Hevy/comments/1q6e2fx/2025_hevy_recap_update/)

So the churn thesis is only partly a logging thesis. Some people stop because the log feels like extra work. Others already log and still cannot see a clear progress line. A Labs entry that only speeds up typing helps the first group and looks redundant to the second.

### Friend sessions

People do ask for this. “I was wondering whether it is possible to add others to workout, so they don’t also have to write it down.” [Adding others to workout](https://www.reddit.com/r/Hevy/comments/1lienr4/adding_others_to_workout/) Another post asked to tag training partners in a way other than the workout description. [Joint Workout Suggestion](https://www.reddit.com/r/Hevy/comments/1xjk2z9/joint_workout_suggestion/) Hevy’s public API does not expose friends, feeds, or another user’s private workouts. The help article says the same.
## The three ideas

| Idea | Pros | Cons | Rule and judge fit |
| --- | --- | --- | --- |
| Phone on the weight, detect load and reps, write the set | Matches the forgotten-set complaint. If it worked, logging could happen with the phone in a pocket. | A phone accelerometer cannot read plate weight. Machines, dumbbells, and cable stacks do not share one motion. Gyms are noisy and phones sit in bags. Watch rep-counters are already described as unreliable. A judge cannot see value in two minutes without a trusted sensor, a calibration step, and a real set. This machine could not test a sensor. | Writing the user’s own confirmed sets is allowed. Auto-writing guessed sets is a bad Utility entry because Utility is judged on reliability. Do not present a mock as a working sensor. |
| Friend session: “friend X did this together,” or one avatar sets both people’s weights | Real request. Could make a shared session feel social. | The API cannot read friends or write another person’s account. “Friend X did this” on your workout is a note, not their log. Setting both people’s weights needs both people to connect, which burns the 10-account test limit and needs the friend’s consent. Copying one person’s sets onto the other person’s history creates false progress. A joint leaderboard is cross-user scoring and needs Hevy approval. | Conflicts with the ban on combining data across users, and with coach or leaderboard sharing unless Hevy approves it. Privacy risk if one phone holds two people’s loads. Poor judge test: the judge would need a second connected account. |
| Video that auto-cuts reels and auto-reviews the set | Shareable. Could sit near Funniest or a social demo. | This is not a logging fix. Form review from gym video is unreliable, and a wrong “review” is worse than no review. Filming other people is a privacy problem. The public upload endpoint is for images, 3 media per workout, resized small. Hevy already lets people upload photos and videos, and the October update said more image and video formats are planned. | Camera footage of a gym is personal data and needs a privacy notice. Auto-review that sends video to an AI provider must name the provider and retention, and must not train on Hevy data. Weak fit for a judge’s own account in two minutes. Earlier idea notes had already set camera rep-counting aside. |

## Better logging approaches that fit the API
These assume the lifter’s own account, read-workout, read-routine, read-exercise, and modify-workout. Nothing is written until the lifter confirms.
- Same Set, the prototype. In the gym, open today’s routine. Each set is already filled with last time’s weight and reps. One tap logs it. Plus and minus change only the number that moved. At the end, the screen shows each set against last session, then previews POST /v1/workouts with title, start and end time, is_private: true, exercise template ids, and sets with weight_kg and reps. Hevy stays the history. The companion does not keep a second log.
- Forgot-to-log rebuild. After the session, the app loads the routine and last performance. The lifter confirms the card, edits any set that differed, and saves once. This matches the Reddit posts about forgetting to tick sets. It is honest only if the lifter still remembers the session. It should not invent missed sets.
- After-gym note, typed or spoken, then a confirm screen. Hevy’s AI category example is “a voice note after the gym that becomes a logged workout.” That is a better voice use than shouting between sets. The app maps phrases to the user’s exercise templates, shows the parsed sets, and writes only after approval. Gym-floor voice logging is the version users rejected.
- Watch-sync rescue, read only until confirm. If a finished Hevy workout is missing sets the lifter says they did, show the gap and offer to add those sets with PUT /v1/workouts/{id}. This depends on the lifter’s statement. The API cannot see the watch session itself. The help article says live watch sync is not in the public API.
What these write to Hevy: one completed workout, or an edit of a workout the same user already saved. Optional later: one image on that workout, if the lifter chooses it. No friend data, no cross-user stats, no default social repost.
Judge path for idea 1: connect Hevy, open the demo or the judge’s latest routine, log three sets, see the progress line, confirm the write. An empty account needs a starter routine, or the two-minute test fails.
