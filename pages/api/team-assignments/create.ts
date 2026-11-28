import prisma from "../../../lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authConfig } from "../auth/[...nextauth]";
import {
  RingWithAssignments,
  UmpirePagePlayer
} from "../../../types/umpirepage";
import { umpirePagePlayerSelect } from "../../../lib/prisma-selects";

const isCurrentUserAuthorized = async (tournamentId, req, res) => {
  const session = await getServerSession(req, res, authConfig);
  if (!session || !tournamentId) return false;

  const umpire = await prisma.umpire.findFirst({
    where: {
      userId: session.user.id,
      tournamentId: tournamentId
    }
  });
  return !!umpire;
};

const getAuthorizedTournamentId = async (
  newTeamAssignments,
  req,
  res
): Promise<string | null> => {
  if (!Array.isArray(newTeamAssignments) || newTeamAssignments.length === 0)
    return null;

  const ringIds = Array.from(
    new Set<string>(newTeamAssignments.map((a) => a.teamAssignmentRingId))
  );
  if (ringIds.length !== 1 || !ringIds[0]) return null;

  const ring = await prisma.teamAssignmentRing.findUnique({
    where: { id: ringIds[0] }
  });
  if (!ring || !(await isCurrentUserAuthorized(ring.tournamentId, req, res)))
    return null;

  const teamIds = Array.from(
    new Set<string>(
      newTeamAssignments.flatMap((a) => [a.huntingTeamId, a.targetTeamId])
    )
  );
  const teamsInTournament = await prisma.team.count({
    where: { id: { in: teamIds }, tournamentId: ring.tournamentId }
  });
  if (teamsInTournament !== teamIds.length) return null;

  return ring.tournamentId;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const newTeamAssignments = JSON.parse(req.body);
  const tournamentId = await getAuthorizedTournamentId(
    newTeamAssignments,
    req,
    res
  );
  if (!tournamentId) {
    console.log("Unauthorized assignment create attempt!");
    return res.status(403).end();
  }
  const savedTeamAssignments = await prisma.teamAssignment.createManyAndReturn({
    data: newTeamAssignments
  });

  const assignment = await prisma.assignment.findFirst({
    where: {
      teamAssignmentRingId: savedTeamAssignments[0].teamAssignmentRingId
    }
  });

  const teams = await prisma.team.findMany({
    where: { tournamentId },
    include: {
      players: true
    }
  });

  let playerAssignments = [];

  savedTeamAssignments.forEach((savedTeamAssignment) => {
    const hunterPlayers = teams.find(
      (team) => team.id === savedTeamAssignment.huntingTeamId
    )?.players;

    const targetPlayers = teams
      .find((team) => team.id === savedTeamAssignment.targetTeamId)
      ?.players.filter((player) => player.state === "ACTIVE");

    hunterPlayers.forEach((hunter) => {
      targetPlayers.forEach((target) => {
        playerAssignments.push({
          hunterId: hunter.id,
          targetId: target.id,
          teamAssignmentRingId: savedTeamAssignment.teamAssignmentRingId,
          ringId: assignment.ringId
        });
      });
    });
  });

  await prisma.assignment.createMany({
    data: playerAssignments
  });

  const updatedPlayers: UmpirePagePlayer[] = await prisma.player.findMany({
    where: { tournamentId },
    select: umpirePagePlayerSelect
  });

  const playerRings: RingWithAssignments[] =
    await prisma.assignmentRing.findMany({
      where: {
        tournamentId,
        assignments: {
          some: {}
        }
      },
      include: {
        assignments: true
      }
    });

  res.json({ savedTeamAssignments, players: updatedPlayers, playerRings });
}
