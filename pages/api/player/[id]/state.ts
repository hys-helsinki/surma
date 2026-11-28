import prisma from "../../../../lib/prisma";
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authConfig } from "../../auth/[...nextauth]";
import { FeatureFlag } from "../../../../lib/constants";
import {
  RingWithAssignments,
  UmpirePagePlayer
} from "../../../../types/umpirepage";
import { umpirePagePlayerSelect } from "../../../../lib/prisma-selects";

const updateTeamGameRings = async (
  killedPlayerId: string,
  tournamentId: string
) => {
  // Nämä tehdään jos kyseessä joukkueturnaus
  if (FeatureFlag.DELETE_DEAD_HUNTER_ASSIGNMENTS) {
    // Käytössä featureflag, koska vuoden 2025 joukkueturnauksessa oli käytössä erikoissääntö jossa kohteita ei heti poisteta kuolleilta pelaajilta.
    // Sääntö oli toimiva, joten jätetään featureflag toistaiseksi.

    await prisma.assignment.deleteMany({
      where: {
        OR: [
          {
            hunterId: killedPlayerId
          },
          {
            targetId: killedPlayerId
          }
        ]
      }
    });
  } else {
    // Poistetaan joka tapauksessa pelaaja metsästäjien kohteista, koska muuten toimeksiannot pitää itse klikkailla pois kannasta.
    // Ideana kuitenkin on, ettei kuollutta pelaajaa jahtaa enää kukaan.
    await prisma.assignment.deleteMany({
      where: {
        targetId: killedPlayerId
      }
    });

    // Poistetaan tyhjät ringit, joita saattaa jäädä kantaan näiden muiden poistojen jälkeen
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
  }
};

const updateSoloGameRings = async (
  killedPlayerId: string,
  tournamentId: string
) => {
  // Tehdään vain yksilöturnauksissa, koska muuten menee hankalaksi
  const rings = await prisma.assignmentRing.findMany({
    where: { tournamentId },
    include: { assignments: true }
  });

  let newAssignments = [];

  rings.forEach((ring) => {
    // Tehdään oletus, että yhdessä ringissä pelaaja jahtaa vain yhtä kohdetta ja hänellä on vain yksi metsästäjä
    const killedPlayerAsTarget = ring.assignments.find(
      (a) => a.targetId === killedPlayerId
    );
    const killedPlayerAsHunter = ring.assignments.find(
      (a) => a.hunterId === killedPlayerId
    );
    if (
      killedPlayerAsHunter &&
      killedPlayerAsTarget &&
      killedPlayerAsTarget.hunterId !== killedPlayerAsHunter.targetId // Jotta rinkiin ei tule toimeksiantoja, joissa pelaaja jahtaa itseään
    ) {
      newAssignments.push({
        hunterId: killedPlayerAsTarget.hunterId,
        targetId: killedPlayerAsHunter.targetId,
        ringId: ring.id
      });
    }
  });

  await prisma.assignment.createMany({
    data: newAssignments
  });

  await prisma.assignment.deleteMany({
    where: {
      OR: [
        {
          hunterId: killedPlayerId
        },
        {
          targetId: killedPlayerId
        }
      ]
    }
  });

  await prisma.assignmentRing.deleteMany({
    where: {
      tournamentId,
      assignments: {
        none: {}
      }
    }
  });
};

const isCurrentUserAuthorized = async (playerId, req, res) => {
  const session = await getServerSession(req, res, authConfig);
  if (!session) return false;

  const updatedPlayer = await prisma.player.findFirst({
    where: {
      id: playerId
    },
    select: {
      tournamentId: true
    }
  });
  if (!updatedPlayer) return false;
  const umpire = await prisma.umpire.findFirst({
    where: {
      userId: session.user.id,
      tournamentId: updatedPlayer.tournamentId
    }
  });
  return umpire != null;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (!(await isCurrentUserAuthorized(req.query.id, req, res))) {
    return res.status(403).end();
  }
  if (req.method === "PATCH") {
    const playerId = req.query.id as string;
    const { state, teamGame } = JSON.parse(req.body);
    const { tournamentId } = await prisma.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { tournamentId: true }
    });

    if (state === "DEAD") {
      if (teamGame) {
        await updateTeamGameRings(playerId, tournamentId);
      } else {
        await updateSoloGameRings(playerId, tournamentId);
      }
    }

    await prisma.player.update({
      where: { id: playerId },
      data: { state }
    });

    const updatedPlayerList: UmpirePagePlayer[] = await prisma.player.findMany({
      where: { tournamentId },
      select: umpirePagePlayerSelect
    });
    const rings: RingWithAssignments[] = await prisma.assignmentRing.findMany({
      where: { tournamentId },
      include: { assignments: true }
    });
    res.json({ updatedPlayerList, rings });
  }
}
