import { sequelize } from '../config/mysql';
import { User } from './User';
import { Tournament } from './Tournament';
import { Team } from './Team';
import { Player } from './Player';
import { Match } from './Match';
import { MatchSet } from './Set';
import { Announcement } from './Announcement';
import { Sponsor } from './Sponsor';
import { SiteSetting } from './SiteSetting';
import { TournamentRegistration } from './TournamentRegistration';
import { MatchStatistic } from './MatchStatistic';
import { PlayerMatchStatistic } from './PlayerMatchStatistic';
import { PlayerTournamentStatistic } from './PlayerTournamentStatistic';
import { PlayerCareerStatistic } from './PlayerCareerStatistic';
import { TeamMatchStatistic } from './TeamMatchStatistic';
import { TeamTournamentStatistic } from './TeamTournamentStatistic';
import { TeamCareerStatistic } from './TeamCareerStatistic';

// Associations
Tournament.hasMany(Team, { foreignKey: 'tournamentId', as: 'teams' });
Team.belongsTo(Tournament, { foreignKey: 'tournamentId' });

Team.hasMany(Player, { foreignKey: 'teamId', as: 'players' });
Player.belongsTo(Team, { foreignKey: 'teamId' });

// Coach (User) ↔ Team
Team.belongsTo(User, { foreignKey: 'coachId', as: 'coach' });
User.hasMany(Team, { foreignKey: 'coachId', as: 'managedTeams' });

Tournament.hasMany(Match, { foreignKey: 'tournamentId', as: 'matches' });
Match.belongsTo(Tournament, { foreignKey: 'tournamentId' });
Match.belongsTo(Team, { foreignKey: 'homeTeamId', as: 'homeTeam' });
Match.belongsTo(Team, { foreignKey: 'awayTeamId', as: 'awayTeam' });
Match.belongsTo(User, { foreignKey: 'statisticianId', as: 'statistician' });

Match.hasMany(MatchSet, { foreignKey: 'matchId', as: 'sets' });
MatchSet.belongsTo(Match, { foreignKey: 'matchId' });

// Tournament registration (coach applies to enter team into tournament)
Tournament.hasMany(TournamentRegistration, { foreignKey: 'tournamentId', as: 'registrations' });
TournamentRegistration.belongsTo(Tournament, { foreignKey: 'tournamentId' });
Team.hasMany(TournamentRegistration, { foreignKey: 'teamId', as: 'registrations' });
TournamentRegistration.belongsTo(Team, { foreignKey: 'teamId' });
TournamentRegistration.belongsTo(User, { foreignKey: 'coachId', as: 'coach' });

// Statistics persistence layer ----------------------------------------------
// Match-level
Match.hasOne(MatchStatistic, { foreignKey: 'matchId', as: 'matchStat' });
MatchStatistic.belongsTo(Match, { foreignKey: 'matchId' });
MatchStatistic.belongsTo(Player, { foreignKey: 'mvpPlayerId', as: 'mvp' });
MatchStatistic.belongsTo(TeamMatchStatistic, { foreignKey: 'homeTeamStatId', as: 'homeStat' });
MatchStatistic.belongsTo(TeamMatchStatistic, { foreignKey: 'awayTeamStatId', as: 'awayStat' });

// Player aggregates
Player.hasMany(PlayerMatchStatistic, { foreignKey: 'playerId', as: 'matchStats' });
PlayerMatchStatistic.belongsTo(Player, { foreignKey: 'playerId' });
Match.hasMany(PlayerMatchStatistic, { foreignKey: 'matchId', as: 'playerStats' });
PlayerMatchStatistic.belongsTo(Match, { foreignKey: 'matchId' });

Player.hasMany(PlayerTournamentStatistic, { foreignKey: 'playerId', as: 'tournamentStats' });
PlayerTournamentStatistic.belongsTo(Player, { foreignKey: 'playerId' });
Tournament.hasMany(PlayerTournamentStatistic, { foreignKey: 'tournamentId', as: 'playerStats' });
PlayerTournamentStatistic.belongsTo(Tournament, { foreignKey: 'tournamentId' });

Player.hasOne(PlayerCareerStatistic, { foreignKey: 'playerId', as: 'careerStat' });
PlayerCareerStatistic.belongsTo(Player, { foreignKey: 'playerId' });

// Team aggregates
Team.hasMany(TeamMatchStatistic, { foreignKey: 'teamId', as: 'matchStats' });
TeamMatchStatistic.belongsTo(Team, { foreignKey: 'teamId' });
Match.hasMany(TeamMatchStatistic, { foreignKey: 'matchId', as: 'teamStats' });
TeamMatchStatistic.belongsTo(Match, { foreignKey: 'matchId' });

Team.hasMany(TeamTournamentStatistic, { foreignKey: 'teamId', as: 'tournamentStats' });
TeamTournamentStatistic.belongsTo(Team, { foreignKey: 'teamId' });
Tournament.hasMany(TeamTournamentStatistic, { foreignKey: 'tournamentId', as: 'teamStats' });
TeamTournamentStatistic.belongsTo(Tournament, { foreignKey: 'tournamentId' });

Team.hasOne(TeamCareerStatistic, { foreignKey: 'teamId', as: 'careerStat' });
TeamCareerStatistic.belongsTo(Team, { foreignKey: 'teamId' });

export async function syncAll({ alter = false } = {}) {
  await sequelize.sync({ alter });
}

export {
  sequelize,
  User, Tournament, Team, Player, Match, MatchSet,
  Announcement, Sponsor, SiteSetting, TournamentRegistration,
  MatchStatistic, PlayerMatchStatistic, PlayerTournamentStatistic,
  PlayerCareerStatistic, TeamMatchStatistic, TeamTournamentStatistic,
  TeamCareerStatistic,
};
