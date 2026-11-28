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

const isDeleteAuthorized = async (assignmentId, req, res) => {
  const assignmentToDelete = await prisma.teamAssignment.findUnique({
    where: {
      id: assignmentId
    },
    include: {
      teamAssignmentRing: true
    }
  });
  if (!assignmentToDelete?.teamAssignmentRing) return false;
  return isCurrentUserAuthorized(
    assignmentToDelete.teamAssignmentRing.tournamentId,
    req,
    res
  );
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const assignmentId = req.body;
  if (!(await isDeleteAuthorized(assignmentId, req, res))) {
    console.log("Unauthorized assigment delete attempt!");
    return res.status(403).end();
  }
  const { teamAssignmentRing } = await prisma.teamAssignment.findUniqueOrThrow({
    where: { id: assignmentId },
    include: { teamAssignmentRing: true }
  });
  const tournamentId = teamAssignmentRing.tournamentId;
  const deletedTeamAssignment = await prisma.teamAssignment.delete({
    where: {
      id: assignmentId
    },
    include: {
      huntingTeam: {
        include: {
          players: true
        }
      },
      targetTeam: {
        include: {
          players: true
        }
      }
    }
  });

  const hunterIds = deletedTeamAssignment.huntingTeam.players.map((p) => p.id);
  const targetIds = deletedTeamAssignment.targetTeam.players.map((p) => p.id);

  await prisma.assignment.deleteMany({
    where: {
      AND: [
        {
          hunterId: {
            in: hunterIds
          }
        },
        {
          targetId: {
            in: targetIds
          }
        }
      ]
    }
  });

  // Poistetaan tyhjät ringit
  await prisma.assignmentRing.deleteMany({
    where: {
      tournamentId,
      assignments: {
        none: {}
      }
    }
  });

  await prisma.teamAssignmentRing.deleteMany({
    where: {
      tournamentId,
      assignments: {
        none: {}
      }
    }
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

  res.json({
    deletedTeamAssignment,
    players: updatedPlayers,
    playerRings
  });
}
