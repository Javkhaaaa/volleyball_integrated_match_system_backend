import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const REGISTRATION_STATUS = Object.freeze({
  PENDING:   'PENDING',
  APPROVED:  'APPROVED',
  REJECTED:  'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
});

// A coach's request to enter their team into a tournament. Admin reviews and
// approves; on approve we also write Team.tournamentId so the team appears in
// the tournament's roster.
export const TournamentRegistration = sequelize.define('TournamentRegistration', {
  id:           { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  tournamentId: { type: DataTypes.INTEGER, allowNull: false },
  teamId:       { type: DataTypes.INTEGER, allowNull: false },
  coachId:      { type: DataTypes.INTEGER, allowNull: true },
  status: {
    type: DataTypes.ENUM(...Object.values(REGISTRATION_STATUS)),
    allowNull: false,
    defaultValue: REGISTRATION_STATUS.PENDING,
  },
  note:      { type: DataTypes.STRING(500), allowNull: true },
  adminNote: { type: DataTypes.STRING(500), allowNull: true },
  decidedAt: { type: DataTypes.DATE, allowNull: true },
  decidedBy: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'tournament_registrations',
  indexes: [
    { name: 'reg_tournament_team', unique: true, fields: ['tournament_id', 'team_id'] },
  ],
});
